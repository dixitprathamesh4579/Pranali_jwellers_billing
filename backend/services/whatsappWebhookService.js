const pool = require("../config/db");

// ==========================================
// MESSAGE HELPERS
// ==========================================

const normalizeMessageType = (type) => {
    const types = {
        text: "TEXT",
        image: "IMAGE",
        video: "VIDEO",
        document: "DOCUMENT",
        audio: "AUDIO",
        sticker: "STICKER",
        location: "LOCATION",
        contacts: "CONTACTS",
        button: "BUTTON",
        interactive: "INTERACTIVE"
    };

    return types[type] || "UNKNOWN";
};

// Extract readable text.
const extractMessageText = (message) => {
    switch (message.type) {
        case "text":
            return message.text?.body || "";

        case "image":
            return message.image?.caption || "[Image received]";

        case "document":
            return (
                message.document?.caption ||
                message.document?.filename ||
                "[Document received]"
            );

        case "video":
            return message.video?.caption || "[Video received]";

        case "audio":
            return "[Audio received]";

        case "sticker":
            return "[Sticker received]";

        case "location":
            return "[Location received]";

        case "contacts":
            return "[Contact received]";

        case "button":
            return message.button?.text || "[Button reply]";

        case "interactive":
            return (
                message.interactive?.button_reply?.title ||
                message.interactive?.list_reply?.title ||
                "[Interactive reply]"
            );

        default:
            return `[${message.type || "Unknown"} message]`;
    }
};

// Extract media details.
const extractMediaDetails = (message) => {
    const mediaTypes = [
        "image",
        "video",
        "document",
        "audio",
        "sticker"
    ];

    if (!mediaTypes.includes(message.type)) {
        return {
            mediaId: null,
            mimeType: null,
            filename: null,
            caption: null
        };
    }

    const media = message[message.type] || {};

    return {
        mediaId: media.id || null,
        mimeType: media.mime_type || null,
        filename: media.filename || null,
        caption: media.caption || null
    };
};

// Convert Meta Unix timestamp.
const convertTimestamp = (timestamp) => {
    const date = new Date(Number(timestamp) * 1000);

    return Number.isNaN(date.getTime())
        ? new Date()
        : date;
};

// ==========================================
// SAVE INCOMING MESSAGE
// ==========================================

const saveIncomingMessage = async (message, contacts = []) => {
    const whatsappPhone =
        String(message.from || "").replace(/\D/g, "");

    if (!whatsappPhone || !message.id) {
        console.warn("Invalid incoming WhatsApp message.");
        return;
    }

    const contact = contacts.find(
        item => item.wa_id === message.from
    );

    const customerName =
        contact?.profile?.name || null;

    const messageText =
        extractMessageText(message);

    const messageType =
        normalizeMessageType(message.type);

    const media =
        extractMediaDetails(message);

    const messageTimestamp =
        convertTimestamp(message.timestamp);

    const connection =
        await pool.getConnection();

    try {
        await connection.beginTransaction();

        // Create conversation.
        await connection.execute(
            `INSERT INTO whatsapp_conversations
                (whatsapp_phone, customer_name)
             VALUES (?, ?)
             ON DUPLICATE KEY UPDATE
                customer_name = COALESCE(
                    customer_name,
                    VALUES(customer_name)
                )`,
            [whatsappPhone, customerName]
        );

        // Get conversation.
        const [conversations] =
            await connection.execute(
                `SELECT id
                 FROM whatsapp_conversations
                 WHERE whatsapp_phone = ?
                 LIMIT 1`,
                [whatsappPhone]
            );

        if (!conversations.length) {
            throw new Error(
                "WhatsApp conversation not found."
            );
        }

        const conversationId =
            conversations[0].id;

        // Save message and media metadata.
        const [insertResult] =
            await connection.execute(
                `INSERT IGNORE INTO whatsapp_messages
                (
                    conversation_id,
                    whatsapp_message_id,
                    direction,
                    message_type,
                    message_text,
                    message_status,
                    \`timestamp\`,
                    media_id,
                    media_mime_type,
                    media_filename,
                    media_caption
                )
                VALUES (
                    ?, ?, 'INBOUND', ?, ?, 'RECEIVED',
                    ?, ?, ?, ?, ?
                )`,
                [
                    conversationId,
                    message.id,
                    messageType,
                    messageText,
                    messageTimestamp,
                    media.mediaId,
                    media.mimeType,
                    media.filename,
                    media.caption
                ]
            );

        // Update conversation only for a new message.
        if (insertResult.affectedRows > 0) {
            await connection.execute(
                `UPDATE whatsapp_conversations
                 SET
                    last_message = CASE
                        WHEN last_message_at IS NULL
                             OR last_message_at <= ?
                        THEN ?
                        ELSE last_message
                    END,
                    last_message_at = CASE
                        WHEN last_message_at IS NULL
                             OR last_message_at <= ?
                        THEN ?
                        ELSE last_message_at
                    END,
                    unread_count = unread_count + 1
                 WHERE id = ?`,
                [
                    messageTimestamp,
                    messageText,
                    messageTimestamp,
                    messageTimestamp,
                    conversationId
                ]
            );
        }

        await connection.commit();

        console.log(
            "Incoming WhatsApp message saved:",
            message.id,
            messageType
        );

    } catch (error) {
        await connection.rollback();

        console.error(
            "Save incoming WhatsApp message error:",
            error
        );

        throw error;

    } finally {
        connection.release();
    }
};

// ==========================================
// UPDATE MESSAGE STATUS
// ==========================================

const updateMessageStatus = async (status) => {
    if (!status.id || !status.status) return;

    const newStatus = status.status.toUpperCase();

    const statusRank = {
        SENT: 1,
        DELIVERED: 2,
        READ: 3
    };

    try {
        const [existingMessages] = await pool.execute(
            `SELECT message_status
             FROM whatsapp_messages
             WHERE whatsapp_message_id = ?
             LIMIT 1`,
            [status.id]
        );

        if (!existingMessages.length) return;

        const currentStatus =
            existingMessages[0].message_status?.toUpperCase();

        // Always allow FAILED status
        if (newStatus === "FAILED") {
            await pool.execute(
                `UPDATE whatsapp_messages
                 SET message_status = ?
                 WHERE whatsapp_message_id = ?`,
                [newStatus, status.id]
            );

            console.log(`WhatsApp message ${status.id} status: FAILED`);
            return;
        }

        // Prevent status regression
        const currentRank = statusRank[currentStatus] || 0;
        const newRank = statusRank[newStatus] || 0;

        if (newRank > currentRank) {
            await pool.execute(
                `UPDATE whatsapp_messages
                 SET message_status = ?
                 WHERE whatsapp_message_id = ?`,
                [newStatus, status.id]
            );
        }

        console.log(`WhatsApp message ${status.id} status: ${newStatus}`);
    } catch (error) {
        console.error("Message status update error:", error);
    }
};
// ==========================================
// MAIN WEBHOOK PROCESSOR
// ==========================================

const processWhatsAppWebhook = async (body) => {
    if (
        body.object !==
        "whatsapp_business_account"
    ) {
        return;
    }

    for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
            const value = change.value || {};

            // Incoming messages.
            for (const message of value.messages || []) {
                await saveIncomingMessage(
                    message,
                    value.contacts || []
                );
            }

            // Sent/delivered/read/failed statuses.
            for (const status of value.statuses || []) {
                await updateMessageStatus(status);
            }
        }
    }
};

module.exports = {
    processWhatsAppWebhook
};