const express = require("express");
const multer = require("multer");

const router = express.Router();

const authenticateToken = require("../middleware/authmiddleware");

// Chat controllers
const {
    getConversations,
    getConversationMessages,
    getWhatsAppMedia,
    markConversationAsRead,
    sendChatMessage,
    sendChatMedia,
    createConversation,
    deleteConversation
} = require("../controllers/whatsappChatController");

// Existing WhatsApp controllers
const {
    sendWhatsAppDueReminder,
    sendWhatsAppBillPdf
} = require("../controllers/whatsappController");


// ==========================================
// MULTER CONFIGURATION
// ==========================================

const allowedMimeTypes = [
    "image/jpeg",
    "image/png",
    "video/mp4",
    "video/3gpp",
    "application/pdf"
];

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 16 * 1024 * 1024
    },

    fileFilter: (req, file, callback) => {

        if (!allowedMimeTypes.includes(file.mimetype)) {
            return callback(
                new Error(
                    "Only JPG, PNG, MP4, 3GP and PDF files are supported."
                )
            );
        }

        callback(null, true);
    }
});


// ==========================================
// EXISTING WHATSAPP FEATURES
// ==========================================

// Send due reminder
router.post(
    "/send-due-reminder",
    authenticateToken,
    sendWhatsAppDueReminder
);

// Send bill PDF
router.post(
    "/send-bill-pdf",
    authenticateToken,
    upload.single("pdf"),
    sendWhatsAppBillPdf
);


// ==========================================
// WHATSAPP CHAT FEATURES
// ==========================================

// Create or open conversation
router.post(
    "/conversations",
    authenticateToken,
    createConversation
);

// Get all conversations
router.get(
    "/conversations",
    authenticateToken,
    getConversations
);

// Get conversation messages
router.get(
    "/conversations/:id/messages",
    authenticateToken,
    getConversationMessages
);

// Mark conversation as read
router.patch(
    "/conversations/:id/read",
    authenticateToken,
    markConversationAsRead
);

// Send text message
router.post(
    "/conversations/:id/messages",
    authenticateToken,
    sendChatMessage
);

// Send image, video or PDF
// Frontend must use FormData field name: media
router.post(
    "/conversations/:id/media",
    authenticateToken,
    upload.single("media"),
    sendChatMedia
);

// Retrieve incoming or outgoing media
router.get(
    "/media/:messageId",
    authenticateToken,
    getWhatsAppMedia
);

// Delete conversation
router.delete(
    "/conversations/:id",
    authenticateToken,
    deleteConversation
);


// ==========================================
// MULTER ERROR HANDLER
// ==========================================

router.use((error, req, res, next) => {

    if (error instanceof multer.MulterError) {

        if (error.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({
                success: false,
                message: "File size cannot exceed 16 MB."
            });
        }

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    if (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    next();
});


module.exports = router;