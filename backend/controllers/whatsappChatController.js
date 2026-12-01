const pool = require("../config/db");

const {
    sendTextMessage,
    uploadWhatsAppChatMedia,
    sendWhatsAppMediaMessage,
    downloadWhatsAppMedia
} = require("../services/whatsappService");

const path = require("path");

// ==========================================
// MEDIA HELPERS
// ==========================================

const getMediaType = (mimeType) => {
    const mime = String(mimeType || "").toLowerCase();

    if (mime.startsWith("image/")) return "IMAGE";
    if (mime.startsWith("video/")) return "VIDEO";
    if (mime === "application/pdf") return "DOCUMENT";

    return null;
};

const cleanFilename = (filename) => {
    return path.basename(String(filename || "file"))
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(0, 200);
};

const getRecipientPhone = (phone) => {
    const recipientPhone = String(phone || "").replace(/\D/g, "");

    if (!/^91[6-9]\d{9}$/.test(recipientPhone)) {
        throw new Error("Invalid WhatsApp recipient number.");
    }

    return recipientPhone;
};


// ==========================================
// GET ALL WHATSAPP CONVERSATIONS
// ==========================================

const getConversations = async (req, res) => {
    try {
        const [conversations] = await pool.execute(
            `SELECT
                id,
                whatsapp_phone,
                customer_name,
                last_message,
                last_message_at,
                unread_count,
                created_at,
                updated_at
             FROM whatsapp_conversations
             ORDER BY
                last_message_at IS NULL ASC,
                last_message_at DESC,
                id DESC`
        );

        return res.status(200).json({
            success: true,
            conversations
        });

    } catch (error) {
        console.error("Get WhatsApp conversations error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch WhatsApp conversations."
        });
    }
};


// ==========================================
// GET MESSAGES OF A CONVERSATION
// ==========================================

const getConversationMessages = async (req, res) => {
    try {
        const conversationId = Number(req.params.id);

        if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        const [conversations] = await pool.execute(
            `SELECT
        id,
        whatsapp_phone,
        customer_name,
        (
            SELECT MAX(\`timestamp\`)
            FROM whatsapp_messages
            WHERE conversation_id = whatsapp_conversations.id
              AND direction = 'INBOUND'
        ) AS last_inbound_at
     FROM whatsapp_conversations
     WHERE id = ?
     LIMIT 1`,
            [conversationId]
        );

        if (!conversations.length) {
            return res.status(404).json({
                success: false,
                message: "Conversation not found."
            });
        }

        const [messages] = await pool.execute(
            `SELECT
                id,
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
             FROM whatsapp_messages
             WHERE conversation_id = ?
             ORDER BY \`timestamp\` DESC, id DESC
             LIMIT 100`,
            [conversationId]
        );

        messages.reverse();

        // Construct authenticated media endpoint for each media message.
        messages.forEach((message) => {
            if (message.media_id) {
                message.media_endpoint =
                    `/api/whatsapp/media/${message.id}`;
            } else {
                message.media_endpoint = null;
            }
        });

        const lastInboundAt =
            conversations[0].last_inbound_at;

        const windowExpiresAt = lastInboundAt
            ? new Date(
                new Date(lastInboundAt).getTime() +
                24 * 60 * 60 * 1000
            )
            : null;

        const messagingWindowOpen =
            windowExpiresAt &&
            windowExpiresAt.getTime() > Date.now();

        return res.status(200).json({
            success: true,
            conversation: {
                ...conversations[0],
                messaging_window_open: Boolean(messagingWindowOpen),
                window_expires_at: windowExpiresAt
            },
            messages
        });

    } catch (error) {
        console.error("Get WhatsApp messages error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch WhatsApp messages."
        });
    }
};


// ==========================================
// GET WHATSAPP MEDIA
// ==========================================

const getWhatsAppMedia = async (req, res) => {
    try {
        const messageId = Number(req.params.messageId);

        if (!Number.isSafeInteger(messageId) || messageId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid message ID."
            });
        }

        const [rows] = await pool.execute(
            `SELECT
                id,
                media_id,
                media_mime_type,
                media_filename
             FROM whatsapp_messages
             WHERE id = ?
             LIMIT 1`,
            [messageId]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "Message not found."
            });
        }

        const media = rows[0];

        if (!media.media_id) {
            return res.status(404).json({
                success: false,
                message: "Media is not available for this message."
            });
        }

        const downloaded = await downloadWhatsAppMedia(media.media_id);

        const mimeType =
            downloaded.mimeType ||
            media.media_mime_type ||
            "application/octet-stream";

        const filename = cleanFilename(
            downloaded.filename ||
            media.media_filename ||
            `whatsapp-media-${messageId}`
        );

        // Allow only expected media types to be rendered inline.
        const safeInlineTypes = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "video/mp4",
            "application/pdf"
        ];

        res.setHeader("Content-Type", mimeType);
        res.setHeader(
            "Content-Disposition",
            `${safeInlineTypes.includes(mimeType.toLowerCase())
                ? "inline"
                : "attachment"}; filename="${filename}"`
        );
        res.setHeader("Content-Length", downloaded.fileSize);
        res.setHeader("Cache-Control", "private, no-store");

        return res.status(200).send(downloaded.buffer);

    } catch (error) {
        console.error("Get WhatsApp media error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to retrieve WhatsApp media."
        });
    }
};


// ==========================================
// MARK CONVERSATION AS READ
// ==========================================

const markConversationAsRead = async (req, res) => {
    try {
        const conversationId = Number(req.params.id);

        if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        const [result] = await pool.execute(
            `UPDATE whatsapp_conversations
             SET unread_count = 0
             WHERE id = ?`,
            [conversationId]
        );

        if (result.affectedRows === 0) {
            const [existing] = await pool.execute(
                `SELECT id
                 FROM whatsapp_conversations
                 WHERE id = ?
                 LIMIT 1`,
                [conversationId]
            );

            if (!existing.length) {
                return res.status(404).json({
                    success: false,
                    message: "Conversation not found."
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: "Conversation marked as read."
        });

    } catch (error) {
        console.error("Mark WhatsApp conversation read error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to mark conversation as read."
        });
    }
};


// ==========================================
// SEND WHATSAPP TEXT MESSAGE
// ==========================================

const sendChatMessage = async (req, res) => {
    let connection;

    try {
        const conversationId = Number(req.params.id);
        const message = String(req.body.message || "").trim();

        if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        if (!message) {
            return res.status(400).json({
                success: false,
                message: "Message cannot be empty."
            });
        }

        if (message.length > 4096) {
            return res.status(400).json({
                success: false,
                message: "Message cannot exceed 4096 characters."
            });
        }

        const [conversations] = await pool.execute(
            `SELECT id, whatsapp_phone
             FROM whatsapp_conversations
             WHERE id = ?
             LIMIT 1`,
            [conversationId]
        );

        if (!conversations.length) {
            return res.status(404).json({
                success: false,
                message: "Conversation not found."
            });
        }

        const recipientPhone = getRecipientPhone(
            conversations[0].whatsapp_phone
        );

        const whatsappMessageId = await sendTextMessage({
            recipientPhone,
            message
        });

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [insertResult] = await connection.execute(
            `INSERT INTO whatsapp_messages
            (
                conversation_id,
                whatsapp_message_id,
                direction,
                message_type,
                message_text,
                message_status,
                \`timestamp\`
            )
            VALUES (?, ?, 'OUTBOUND', 'TEXT', ?, 'SENT', NOW())`,
            [conversationId, whatsappMessageId, message]
        );

        await connection.execute(
            `UPDATE whatsapp_conversations
             SET last_message = ?,
                 last_message_at = NOW()
             WHERE id = ?`,
            [message, conversationId]
        );

        await connection.commit();

        return res.status(200).json({
            success: true,
            message: "WhatsApp message sent successfully.",
            whatsappMessageId,
            sentMessage: {
                id: insertResult.insertId,
                conversation_id: conversationId,
                whatsapp_message_id: whatsappMessageId,
                direction: "OUTBOUND",
                message_type: "TEXT",
                message_text: message,
                message_status: "SENT"
            }
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error("WhatsApp Chat Send Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to send WhatsApp message."
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};


// ==========================================
// SEND WHATSAPP IMAGE / VIDEO / PDF
// ==========================================

const sendChatMedia = async (req, res) => {
    let connection;

    try {
        const conversationId = Number(req.params.id);

        if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please select a media file."
            });
        }

        const mimeType = String(req.file.mimetype || "").toLowerCase();
        const mediaType = getMediaType(mimeType);

        if (!mediaType) {
            return res.status(400).json({
                success: false,
                message: "Only images, videos and PDF documents are supported."
            });
        }

        const filename = cleanFilename(req.file.originalname);
        const caption = String(req.body.caption || "").trim().slice(0, 1024);

        const [conversations] = await pool.execute(
            `SELECT id, whatsapp_phone, customer_name
             FROM whatsapp_conversations
             WHERE id = ?
             LIMIT 1`,
            [conversationId]
        );

        if (!conversations.length) {
            return res.status(404).json({
                success: false,
                message: "Conversation not found."
            });
        }

        const recipientPhone = getRecipientPhone(
            conversations[0].whatsapp_phone
        );

        // Upload media to Meta.
        const mediaId = await uploadWhatsAppChatMedia({
            mediaBuffer: req.file.buffer,
            mimeType,
            filename
        });

        // Send the uploaded media.
        const whatsappMessageId = await sendWhatsAppMediaMessage({
            recipientPhone,
            mediaId,
            mediaType: mediaType.toLowerCase(),
            caption,
            filename
        });

        const displayText =
            caption ||
            `[${mediaType} message: ${filename}]`;

        // Save outgoing media message.
        connection = await pool.getConnection();
        await connection.beginTransaction();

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
                media_id,
                media_mime_type,
                media_filename,
                media_caption
            )
            VALUES (?, ?, 'OUTBOUND', ?, ?, 'SENT', NOW(), ?, ?, ?, ?)`,
            [
                conversationId,
                whatsappMessageId,
                mediaType,
                displayText,
                mediaId,
                mimeType,
                filename,
                caption || null
            ]
        );

        await connection.execute(
            `UPDATE whatsapp_conversations
             SET last_message = ?,
                 last_message_at = NOW()
             WHERE id = ?`,
            [displayText, conversationId]
        );

        await connection.commit();

        return res.status(200).json({
            success: true,
            message: "Media sent successfully.",
            sentMessage: {
                id: insertResult.insertId,
                conversation_id: conversationId,
                whatsapp_message_id: whatsappMessageId,
                direction: "OUTBOUND",
                message_type: mediaType,
                message_text: displayText,
                message_status: "SENT",
                media_id: mediaId,
                media_mime_type: mimeType,
                media_filename: filename,
                media_caption: caption || null,
                media_endpoint: `/api/whatsapp/media/${insertResult.insertId}`
            }
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error("WhatsApp Chat Media Send Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to send WhatsApp media."
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
};


// ==========================================
// CREATE WHATSAPP CONVERSATION
// ==========================================

const createConversation = async (req, res) => {
    try {
        const { phone, customer_name } = req.body;

        if (!phone) {
            return res.status(400).json({
                message: "WhatsApp mobile number is required."
            });
        }

        let normalizedPhone = String(phone).replace(/\D/g, "");

        if (normalizedPhone.length === 10) {
            normalizedPhone = "91" + normalizedPhone;
        }

        if (!/^91[6-9]\d{9}$/.test(normalizedPhone)) {
            return res.status(400).json({
                message: "Please enter a valid Indian WhatsApp mobile number."
            });
        }

        const cleanName = String(customer_name || "")
            .trim()
            .slice(0, 150) || null;

        await pool.query(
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

        const [rows] = await pool.query(
            `SELECT *
             FROM whatsapp_conversations
             WHERE whatsapp_phone = ?
             LIMIT 1`,
            [normalizedPhone]
        );

        return res.json({
            success: true,
            conversation: rows[0]
        });

    } catch (error) {
        console.error("Create WhatsApp conversation error:", error);

        return res.status(500).json({
            message: "Failed to create WhatsApp conversation."
        });
    }
};


// ==========================================
// DELETE WHATSAPP CONVERSATION
// ==========================================

const deleteConversation = async (req, res) => {
    try {
        const conversationId = Number(req.params.id);

        if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        const [result] = await pool.execute(
            `DELETE FROM whatsapp_conversations
             WHERE id = ?`,
            [conversationId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Conversation not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Conversation deleted successfully."
        });

    } catch (error) {
        console.error("Delete WhatsApp conversation error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete conversation."
        });
    }
};


// ==========================================
// EXPORTS
// ==========================================

module.exports = {
    getConversations,
    getConversationMessages,
    getWhatsAppMedia,
    markConversationAsRead,
    sendChatMessage,
    sendChatMedia,
    createConversation,
    deleteConversation
};