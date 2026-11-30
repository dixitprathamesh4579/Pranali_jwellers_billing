const pool = require("../config/db");

// Normalize Indian WhatsApp mobile number.
const normalizeWhatsAppPhone = (value) => {
    const digits = String(value || "").replace(/\D/g, "");

    const mobile =
        digits.length === 12 && digits.startsWith("91")
            ? digits.slice(2)
            : digits;

    if (!/^[6-9]\d{9}$/.test(mobile)) {
        throw new Error("Invalid WhatsApp mobile number.");
    }

    return `91${mobile}`;
};

// Create conversation if it doesn't exist.
const getOrCreateConversation = async (
    phone,
    customerName = null,
    connection = pool
) => {
    const normalizedPhone = normalizeWhatsAppPhone(phone);

    const cleanName = String(customerName || "")
        .trim()
        .slice(0, 150) || null;

    await connection.execute(
        `INSERT INTO whatsapp_conversations
            (whatsapp_phone, customer_name)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE
            customer_name = CASE
                WHEN VALUES(customer_name) IS NOT NULL
                     AND VALUES(customer_name) != ''
                THEN VALUES(customer_name)
                ELSE customer_name
            END`,
        [normalizedPhone, cleanName]
    );

    const [rows] = await connection.execute(
        `SELECT id, whatsapp_phone, customer_name
         FROM whatsapp_conversations
         WHERE whatsapp_phone = ?
         LIMIT 1`,
        [normalizedPhone]
    );

    if (!rows.length) {
        throw new Error("Unable to create WhatsApp conversation.");
    }

    return rows[0];
};

// Save an outgoing WhatsApp message.
const saveOutboundMessage = async ({
    phone,
    customerName = null,
    whatsappMessageId,
    messageType = "TEXT",
    messageText = "",
    mediaId = null,
    mediaUrl = null,
    mediaMimeType = null,
    mediaFilename = null,
    mediaCaption = null,
    messageStatus = "SENT",
    timestamp = new Date()
}) => {
    if (!whatsappMessageId) {
        throw new Error("WhatsApp message ID is required.");
    }

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const conversation = await getOrCreateConversation(
            phone,
            customerName,
            connection
        );

        // Avoid duplicate records if the same Meta message is processed again.
        const [existing] = await connection.execute(
            `SELECT id
             FROM whatsapp_messages
             WHERE whatsapp_message_id = ?
             LIMIT 1`,
            [whatsappMessageId]
        );

        if (existing.length) {
            await connection.commit();

            return {
                id: existing[0].id,
                conversation_id: conversation.id,
                duplicate: true
            };
        }

        const displayText =
            String(messageText || mediaCaption || "").trim() ||
            `[${messageType} message]`;

        const [insertResult] = await connection.execute(
            `INSERT INTO whatsapp_messages
            (
                conversation_id,
                whatsapp_message_id,
                direction,
                message_type,
                message_text,
                message_status,
                \`timestamp\`,
                media_url,
                media_id,
                media_mime_type,
                media_filename,
                media_caption
            )
            VALUES (?, ?, 'OUTBOUND', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                conversation.id,
                whatsappMessageId,
                String(messageType).toUpperCase(),
                displayText,
                String(messageStatus).toUpperCase(),
                timestamp,
                mediaUrl,
                mediaId,
                mediaMimeType,
                mediaFilename,
                mediaCaption
            ]
        );

        await connection.execute(
            `UPDATE whatsapp_conversations
             SET last_message = ?,
                 last_message_at = ?
             WHERE id = ?`,
            [
                displayText,
                timestamp,
                conversation.id
            ]
        );

        await connection.commit();

        return {
            id: insertResult.insertId,
            conversation_id: conversation.id,
            whatsapp_message_id: whatsappMessageId,
            duplicate: false
        };

    } catch (error) {
        await connection.rollback();
        throw error;

    } finally {
        connection.release();
    }
};

module.exports = {
    normalizeWhatsAppPhone,
    getOrCreateConversation,
    saveOutboundMessage
};