const QRCode = require("qrcode");


// =====================================================
// COMMON WHATSAPP HELPERS
// =====================================================


// Format amount in Indian currency format.
const formatMoney = (amount) => {
    return Number(amount || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
};


// Validate WhatsApp API configuration.
const getWhatsAppConfig = () => {

    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const apiVersion = process.env.WHATSAPP_API_VERSION;

    if (!token || !phoneNumberId || !apiVersion) {
        throw new Error("WhatsApp API configuration is incomplete.");
    }

    return {
        token,
        phoneNumberId,
        apiVersion
    };

};


// =====================================================
// DUE REMINDER - DYNAMIC UPI QR CODE
// =====================================================


// Generate UPI QR code for the exact outstanding amount.
const generateUPIQR = async (amount, billNumbers) => {

    const upiId = process.env.SHOP_UPI_ID;
    const payeeName = process.env.SHOP_UPI_NAME;

    if (!upiId || !payeeName) {
        throw new Error("UPI payment configuration is incomplete.");
    }

    const dueAmount = Number(amount);

    if (!Number.isFinite(dueAmount) || dueAmount <= 0) {
        throw new Error("Invalid outstanding amount for UPI QR code.");
    }

    const upiParams = new URLSearchParams({
        pa: upiId,
        pn: payeeName,
        am: dueAmount.toFixed(2),
        cu: "INR",
        tn: `Pranali Jewellers Due ${billNumbers}`
    });

    const upiString = `upi://pay?${upiParams.toString()}`;

    const qrBuffer = await QRCode.toBuffer(upiString, {
        type: "png",
        width: 600,
        margin: 2,
        errorCorrectionLevel: "H"
    });

    return qrBuffer;

};


// Upload image media to Meta WhatsApp servers.
const uploadWhatsAppMedia = async (mediaBuffer) => {

    const {
        token,
        phoneNumberId,
        apiVersion
    } = getWhatsAppConfig();

    const formData = new FormData();

    formData.append("messaging_product", "whatsapp");

    formData.append(
        "file",
        new Blob([mediaBuffer], {
            type: "image/png"
        }),
        "Pranali-Jewellers-UPI-QR.png"
    );

    const response = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/media`,
        {
            method: "POST",

            headers: {
                Authorization: `Bearer ${token}`
            },

            body: formData
        }
    );

    const result = await response.json();

    if (!response.ok || !result.id) {

        console.error("WhatsApp QR Upload Error:", result);

        throw new Error(
            result.error?.message ||
            "Unable to upload UPI QR code to WhatsApp."
        );

    }

    return result.id;

};



// Send due reminder WhatsApp template.
const sendWhatsAppTemplate = async ({
    recipientPhone,
    mediaId,
    customerName,
    billNumbers,
    billDates,
    itemNames,
    totalPurchase,
    totalPaid,
    totalDue
}) => {

    const {
        token,
        phoneNumberId,
        apiVersion
    } = getWhatsAppConfig();

    const templateName =
        process.env.WHATSAPP_TEMPLATE_NAME;

    const languageCode =
        process.env.WHATSAPP_TEMPLATE_LANGUAGE || "mr";

    if (!templateName) {
        throw new Error("Due reminder WhatsApp template is not configured.");
    }

    const url =
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;

    const payload = {
        

        messaging_product: "whatsapp",

        recipient_type: "individual",

        to: recipientPhone,

        type: "template",

        template: {

            name: templateName,

            language: {
                code: languageCode
            },

            components: [

                // Dynamic UPI QR image header
                {
                    type: "header",

                    parameters: [
                        {
                            type: "image",

                            image: {
                                id: mediaId
                            }
                        }
                    ]
                },

                // Reminder body parameters
                {
                    type: "body",

                    parameters: [

                        // {{1}} Customer Name
                        {
                            type: "text",
                            text: String(customerName || "")
                        },

                        // {{2}} Bill Number
                        {
                            type: "text",
                            text: String(billNumbers || "")
                        },

                        // {{3}} Bill Date
                        {
                            type: "text",
                            text: String(billDates || "")
                        },

                        // {{4}} Item Name
                        {
                            type: "text",
                            text: String(itemNames || "")
                        },

                        // {{5}} Total Bill Amount
                        {
                            type: "text",
                            text: formatMoney(totalPurchase)
                        },

                        // {{6}} Paid Amount
                        {
                            type: "text",
                            text: formatMoney(totalPaid)
                        },

                        // {{7}} Pending Amount
                        {
                            type: "text",
                            text: formatMoney(totalDue)
                        }

                    ]

                }

            ]

        }

    };
    console.log("WHATSAPP AMOUNT DEBUG:", {
    totalPurchase: formatMoney(totalPurchase),
    totalPaid: formatMoney(totalPaid),
    totalDue: formatMoney(totalDue)
});

    const response = await fetch(url, {

        method: "POST",

        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
        },

        body: JSON.stringify(payload)

    });

    const result = await response.json();

    if (!response.ok || !result.messages?.[0]?.id) {

        console.error("WhatsApp Due Reminder Error:", result);

        throw new Error(
            result.error?.message ||
            "Unable to send WhatsApp due reminder."
        );

    }

    return result.messages[0].id;

};

// Main function for sending due reminder.
// Main function for sending due reminder.
const sendDueReminder = async ({
    recipientPhone,
    customerName,
    billNumbers,
    billDates,
    itemNames,
    totalPurchase,
    totalPaid,
    totalDue
}) => {

    if (!recipientPhone) {
        throw new Error("Recipient WhatsApp number is required.");
    }

    const dueAmount = Number(totalDue);

    if (!Number.isFinite(dueAmount) || dueAmount <= 0) {
        throw new Error("Invalid outstanding amount.");
    }

    // 1. Generate UPI QR for exact outstanding amount.
    const qrBuffer = await generateUPIQR(
        dueAmount,
        billNumbers
    );

    // 2. Upload QR image to Meta.
    const mediaId = await uploadWhatsAppMedia(qrBuffer);

    // 3. Send Marathi due reminder template.
    const messageId = await sendWhatsAppTemplate({

        recipientPhone,

        mediaId,

        customerName,

        billNumbers,

        billDates,

        itemNames,

        totalPurchase,

        totalPaid,

        totalDue: dueAmount

    });

    return {
        messageId,
        mediaId
    };

};


// =====================================================
// WHATSAPP BILL PDF FUNCTIONS
// =====================================================


// Upload PDF document to Meta WhatsApp servers.
const uploadWhatsAppDocument = async (pdfBuffer, filename) => {

    const {
        token,
        phoneNumberId,
        apiVersion
    } = getWhatsAppConfig();

    const formData = new FormData();

    formData.append("messaging_product", "whatsapp");

    formData.append(
        "file",
        new Blob([pdfBuffer], {
            type: "application/pdf"
        }),
        filename
    );

    const response = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/media`,
        {
            method: "POST",

            headers: {
                Authorization: `Bearer ${token}`
            },

            body: formData
        }
    );

    const result = await response.json();

    if (!response.ok || !result.id) {

        console.error("WhatsApp PDF Upload Error:", result);

        throw new Error(
            result.error?.message ||
            "Unable to upload bill PDF to WhatsApp."
        );

    }

    return result.id;

};


// Send bill PDF using approved WhatsApp document template.
const sendWhatsAppBillTemplate = async ({
    recipientPhone,
    mediaId,
    filename,
    customerName,
    billNumber,
    billDate,
    grandTotal,
    paidAmount,
    dueAmount
}) => {
    const {
        token,
        phoneNumberId,
        apiVersion
    } = getWhatsAppConfig();

    const templateName =
        process.env.WHATSAPP_BILL_TEMPLATE_NAME;

    const languageCode =
        process.env.WHATSAPP_BILL_TEMPLATE_LANGUAGE || "mr";

    if (!templateName) {
        throw new Error("Bill WhatsApp template is not configured.");
    }

    const url =
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;

    const payload = {

        messaging_product: "whatsapp",

        recipient_type: "individual",

        to: recipientPhone,

        type: "template",

        template: {

            name: templateName,

            language: {
                code: languageCode
            },

            components: [

                // Document header
                {
                    type: "header",

                    parameters: [
                        {
                            type: "document",

                            document: {
                                id: mediaId,
                                filename
                            }
                        }
                    ]
                },

                // Bill details
                {
                    type: "body",
                    parameters: [
                        {
                            type: "text",
                            text: customerName
                        },
                        {
                            type: "text",
                            text: billNumber
                        },
                        {
                            type: "text",
                            text: billDate
                        },
                        {
                            type: "text",
                            text: formatMoney(grandTotal)
                        },
                        {
                            type: "text",
                            text: formatMoney(paidAmount)
                        },
                        {
                            type: "text",
                            text: formatMoney(dueAmount)
                        }
                    ]
                }
            ]
        }

    };

    const response = await fetch(url, {

        method: "POST",

        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
        },

        body: JSON.stringify(payload)

    });

    const result = await response.json();

    if (!response.ok || !result.messages?.[0]?.id) {

        console.error("WhatsApp Bill Message Error:", result);

        throw new Error(
            result.error?.message ||
            "Unable to send bill PDF through WhatsApp."
        );

    }

    return result.messages[0].id;

};


// Main function for sending bill PDF.
const sendBillPdf = async ({
    recipientPhone,
    pdfBuffer,
    customerName,
    billNumber,
    billDate,
    grandTotal,
    paidAmount,
    dueAmount
}) => {

    if (!pdfBuffer || !Buffer.isBuffer(pdfBuffer)) {
        throw new Error("Valid bill PDF buffer is required.");
    }

    const filename = `Pranali-Jewellers-${billNumber}.pdf`;

    // 1. Upload PDF to Meta.
    const mediaId = await uploadWhatsAppDocument(
        pdfBuffer,
        filename
    );

    // 2. Send document template.
    const messageId = await sendWhatsAppBillTemplate({

        recipientPhone,

        mediaId,

        filename,

        customerName,

        billNumber,

        billDate,

        grandTotal,

        paidAmount,

        dueAmount

    });

    return {
        messageId,
        mediaId
    };

};


// =====================================================
// WHATSAPP CHAT - SEND TEXT MESSAGE
// =====================================================

const sendTextMessage = async ({
    recipientPhone,
    message
}) => {

    const {
        token,
        phoneNumberId,
        apiVersion
    } = getWhatsAppConfig();

    if (!recipientPhone) {
        throw new Error("Recipient WhatsApp number is required.");
    }

    const text = String(message || "").trim();

    if (!text) {
        throw new Error("Message cannot be empty.");
    }

    if (text.length > 4096) {
        throw new Error("Message cannot exceed 4096 characters.");
    }

    const url =
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;

    const payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipientPhone,
        type: "text",
        text: {
            preview_url: false,
            body: text
        }
    };

    const response = await fetch(url, {
        method: "POST",

        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
        },

        body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (!response.ok || !result.messages?.[0]?.id) {

        console.error("WhatsApp Text Message Error:", result);

        throw new Error(
            result.error?.message ||
            "Unable to send WhatsApp message."
        );

    }

    return result.messages[0].id;
};


// =====================================================
// WHATSAPP CHAT - MEDIA UPLOAD, SEND & DOWNLOAD
// =====================================================

// Upload image, video or document to Meta WhatsApp servers.
const uploadWhatsAppChatMedia = async ({
    mediaBuffer,
    mimeType,
    filename
}) => {

    const {
        token,
        phoneNumberId,
        apiVersion
    } = getWhatsAppConfig();

    if (!Buffer.isBuffer(mediaBuffer) || !mediaBuffer.length) {
        throw new Error("Valid media file is required.");
    }

    if (!mimeType || !filename) {
        throw new Error("Media type and filename are required.");
    }

    const formData = new FormData();

    formData.append("messaging_product", "whatsapp");

    formData.append(
        "file",
        new Blob([mediaBuffer], {
            type: mimeType
        }),
        filename
    );

    const response = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/media`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`
            },
            body: formData
        }
    );

    const result = await response.json();

    if (!response.ok || !result.id) {
        console.error("WhatsApp Chat Media Upload Error:", result);

        throw new Error(
            result.error?.message ||
            "Unable to upload media to WhatsApp."
        );
    }

    return result.id;
};


// Send an image, video or PDF/document in a WhatsApp chat.
const sendWhatsAppMediaMessage = async ({
    recipientPhone,
    mediaId,
    mediaType,
    caption = "",
    filename = ""
}) => {

    const {
        token,
        phoneNumberId,
        apiVersion
    } = getWhatsAppConfig();

    if (!recipientPhone || !mediaId) {
        throw new Error("Recipient and media ID are required.");
    }

    const normalizedType = String(mediaType || "").toLowerCase();

    if (!["image", "video", "document"].includes(normalizedType)) {
        throw new Error("Unsupported WhatsApp media type.");
    }

    const mediaObject = {
        id: mediaId
    };

    if (normalizedType === "document") {
        mediaObject.filename = filename || "document.pdf";
    }

    if (caption && normalizedType !== "document" || caption && normalizedType === "document") {
        mediaObject.caption = String(caption).slice(0, 1024);
    }

    const payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipientPhone,
        type: normalizedType,
        [normalizedType]: mediaObject
    };

    const response = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        }
    );

    const result = await response.json();

    if (!response.ok || !result.messages?.[0]?.id) {
        console.error("WhatsApp Chat Media Send Error:", result);

        throw new Error(
            result.error?.message ||
            "Unable to send media through WhatsApp."
        );
    }

    return result.messages[0].id;
};


// Download incoming or previously uploaded WhatsApp media from Meta.
// Meta media URLs are temporary, so retrieve a fresh URL using mediaId.
const downloadWhatsAppMedia = async (mediaId) => {

    const {
        token,
        apiVersion
    } = getWhatsAppConfig();

    if (!mediaId) {
        throw new Error("WhatsApp media ID is required.");
    }

    // Step 1: Get the temporary media URL and metadata.
    const metadataResponse = await fetch(
        `https://graph.facebook.com/${apiVersion}/${mediaId}`,
        {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    const metadata = await metadataResponse.json();

    if (!metadataResponse.ok || !metadata.url) {
        console.error("WhatsApp Media Metadata Error:", metadata);

        throw new Error(
            metadata.error?.message ||
            "Unable to retrieve WhatsApp media information."
        );
    }

    // Step 2: Download the actual media bytes.
    const mediaResponse = await fetch(metadata.url, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    if (!mediaResponse.ok) {
        const errorText = await mediaResponse.text();

        console.error("WhatsApp Media Download Error:", errorText);

        throw new Error("Unable to download WhatsApp media.");
    }

    const arrayBuffer = await mediaResponse.arrayBuffer();

    const mediaBuffer = Buffer.from(arrayBuffer);

    const contentType =
        mediaResponse.headers.get("content-type") ||
        metadata.mime_type ||
        "application/octet-stream";

    return {
        buffer: mediaBuffer,
        mimeType: contentType,
        filename: metadata.filename || null,
        fileSize: mediaBuffer.length
    };
};


// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    sendDueReminder,
    sendBillPdf,
    sendTextMessage,

    // New media functions
    uploadWhatsAppChatMedia,
    sendWhatsAppMediaMessage,
    downloadWhatsAppMedia
};