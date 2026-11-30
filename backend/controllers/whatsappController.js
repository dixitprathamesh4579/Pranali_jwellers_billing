const pool = require("../config/db");

const {
    sendDueReminder,
    sendBillPdf
} = require("../services/whatsappService");

const {
    normalizeWhatsAppPhone,
    saveOutboundMessage
} = require("../utils/whatsappMessageHelper");

// ==========================================
// COMMON HELPERS
// ==========================================

const normalizeIndianMobile = (value) => {
    try {
        return normalizeWhatsAppPhone(value);
    } catch {
        return null;
    }
};

// Format bill date as DD/MM/YYYY.
const formatBillDate = (value) => {
    if (!value) return "";

    const date = String(value).slice(0, 10);
    const parts = date.split("-");

    if (parts.length !== 3) return date;

    return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

// Extract item names from bill JSON.
const extractItemNames = (items) => {
    try {
        const parsedItems =
            typeof items === "string"
                ? JSON.parse(items)
                : items;

        if (!Array.isArray(parsedItems)) {
            return "";
        }

        return parsedItems
            .map(item => item.name)
            .filter(Boolean)
            .join(", ");

    } catch (error) {
        console.error("Item JSON parsing error:", error.message);
        return "";
    }
};

// ==========================================
// SEND WHATSAPP DUE REMINDER
// ==========================================

const sendWhatsAppDueReminder = async (req, res) => {
    try {
        const {
            customerPhone,
            recipientPhone
        } = req.body;

        const normalizedRecipientPhone =
            normalizeIndianMobile(recipientPhone);

        console.log("Customer Phone from frontend:", customerPhone);
        console.log("Recipient Phone from frontend:", recipientPhone);

        if (!customerPhone) {
            return res.status(400).json({
                success: false,
                message: "Customer mobile number is required."
            });
        }

        if (!normalizedRecipientPhone) {
            return res.status(400).json({
                success: false,
                message: "Invalid recipient mobile number."
            });
        }

        // Fetch all customer bills.
        const [bills] = await pool.execute(
            `SELECT
                id,
                bill_number,
                bill_date,
                customer_name,
                items,
                grand_total,
                paid_amount,
                due_amount
             FROM sh_bills
             WHERE customer_phone = ?
             ORDER BY bill_date ASC, id ASC`,
            [customerPhone]
        );

        if (bills.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Customer bills not found."
            });
        }

        // Calculate using integer paise.
        const toPaise = value =>
            Math.round(Number(value || 0) * 100);

        const totalPurchasePaise = bills.reduce(
            (sum, bill) => sum + toPaise(bill.grand_total),
            0
        );

        const totalPaidPaise = bills.reduce(
            (sum, bill) => sum + toPaise(bill.paid_amount),
            0
        );

        const pendingBills = bills.filter(
            bill => toPaise(bill.due_amount) > 0
        );

        const totalDuePaise = pendingBills.reduce(
            (sum, bill) => sum + toPaise(bill.due_amount),
            0
        );

        if (totalDuePaise <= 0) {
            return res.status(400).json({
                success: false,
                message: "No pending dues for this customer."
            });
        }

        const totalPurchase = totalPurchasePaise / 100;
        const totalPaid = totalPaidPaise / 100;
        const totalDue = totalDuePaise / 100;

        const customerName = bills[0].customer_name;

        const billNumbers = pendingBills
            .map(bill => bill.bill_number)
            .join(", ");

        const billDates = pendingBills
            .map(bill => formatBillDate(bill.bill_date))
            .join(", ");

        const itemNames = pendingBills
            .map(bill => extractItemNames(bill.items))
            .filter(Boolean)
            .join(", ");

        // Send reminder through WhatsApp Cloud API.
        const result = await sendDueReminder({
            recipientPhone: normalizedRecipientPhone,
            customerName,
            billNumbers,
            billDates,
            itemNames,
            totalPurchase,
            totalPaid,
            totalDue
        });

        // Save successfully sent reminder in chat history.
        const messageText =
            `🙏 ॥ श्री गणेशाय नमः ॥\n\n` +

            `🌸 *प्रणाली ज्वेलर्स, दिघंची* 🌸\n\n` +

            `नमस्कार ${customerName || "Customer"} जी,\n\n` +

            `आपण आमच्या दुकानातून केलेल्या खरेदीबद्दल मनःपूर्वक धन्यवाद! 🙏\n\n` +

            `आपल्या बिलांची काही रक्कम अद्याप बाकी आहे. त्याची माहिती खालीलप्रमाणे:\n\n` +

            `🧾 *बिलाचा तपशील*\n\n` +

            `▪️ बिल क्रमांक: ${billNumbers}\n` +
            `▪️ बिल तारीख: ${billDates}\n` +
            `▪️ वस्तूचे नाव: ${itemNames || "Jewellery"}\n` +
            `▪️ एकूण बिल रक्कम: ₹${totalPurchase.toLocaleString("en-IN", { maximumFractionDigits: 2 })}\n` +
            `▪️ जमा रक्कम: ₹${totalPaid.toLocaleString("en-IN", { maximumFractionDigits: 2 })}\n` +
            `▪️ बाकी रक्कम: ₹${totalDue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}\n\n` +

            `आपणास नम्र विनंती आहे की, कृपया आपल्या सोयीनुसार बाकी रक्कम जमा करावी.\n\n` +

            `💳 पैसे भरण्यासाठी सोबत दिलेला UPI QR कोड स्कॅन करा.\n\n` +

            `आपल्या सहकार्याची अपेक्षा आहे.\n\n` +

            `धन्यवाद! 🙏\n\n` +

            `आपले विश्वासू,\n` +
            `💎 *प्रणाली ज्वेलर्स*\n` +
            `📍 दिघंची, महाराष्ट्र\n` +
            `📞 9421124579`;

        await saveOutboundMessage({
            phone: normalizedRecipientPhone,
            customerName,
            whatsappMessageId: result.messageId,
            messageType: "TEMPLATE",
            messageText,
            mediaId: result.mediaId,
            mediaMimeType: "image/png",
            mediaFilename: "Pranali-Jewellers-UPI-QR.png",
            mediaCaption: "UPI QR Code for pending payment",
            messageStatus: "SENT"
        });

        return res.status(200).json({
            success: true,
            message: "WhatsApp reminder sent and saved in chat history.",
            messageId: result.messageId,
            totalDue
        });

    } catch (error) {
        console.error(
            "WhatsApp Due Reminder Error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: error.message ||
                "Failed to send WhatsApp reminder."
        });
    }
};

// ==========================================
// SEND WHATSAPP BILL PDF
// ==========================================

const sendWhatsAppBillPdf = async (req, res) => {
    try {
        const {
            billId,
            recipientPhone
        } = req.body;

        // Validate bill ID.
        if (
            !billId ||
            !Number.isInteger(Number(billId)) ||
            Number(billId) <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid bill ID."
            });
        }

        // Validate recipient mobile.
        const normalizedRecipientPhone =
            normalizeIndianMobile(recipientPhone);

        if (!normalizedRecipientPhone) {
            return res.status(400).json({
                success: false,
                message: "Invalid recipient mobile number."
            });
        }

        // Validate uploaded PDF.
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Bill PDF is required."
            });
        }

        if (req.file.mimetype !== "application/pdf") {
            return res.status(400).json({
                success: false,
                message: "Only PDF files are allowed."
            });
        }

        // Verify actual PDF signature.
        if (
            req.file.buffer.length < 5 ||
            req.file.buffer.subarray(0, 5).toString() !== "%PDF-"
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid PDF file."
            });
        }

        // Fetch actual bill details.
        const [bills] = await pool.execute(
            `SELECT
                id,
                bill_number,
                bill_date,
                customer_name,
                grand_total,
                paid_amount,
                due_amount
             FROM sh_bills
             WHERE id = ?
             LIMIT 1`,
            [Number(billId)]
        );

        if (bills.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Bill not found."
            });
        }

        const bill = bills[0];

        // Format date as DD/MM/YYYY.
        const billDate = (() => {
            if (typeof bill.bill_date === "string") {
                const datePart = bill.bill_date.slice(0, 10);
                const parts = datePart.split("-");

                if (parts.length === 3) {
                    return `${parts[2]}/${parts[1]}/${parts[0]}`;
                }
            }

            return new Date(bill.bill_date).toLocaleDateString(
                "en-GB",
                {
                    timeZone: "Asia/Kolkata"
                }
            );
        })();

        // Send PDF through WhatsApp.
        const result = await sendBillPdf({
            recipientPhone: normalizedRecipientPhone,
            pdfBuffer: req.file.buffer,
            customerName: bill.customer_name,
            billNumber: bill.bill_number,
            billDate,
            grandTotal: bill.grand_total,
            paidAmount: bill.paid_amount,
            dueAmount: bill.due_amount
        });

        const filename =
            `Pranali-Jewellers-${bill.bill_number}.pdf`;

        // Save PDF message in chat history.
        const messageText =
            `🙏 ॥ श्री गणेशाय नमः ॥\n\n` +

            `🌸 प्रणाली ज्वेलर्स, दिघंची 🌸\n\n` +

            `नमस्कार ${bill.customer_name || "Customer"} जी,\n\n` +

            `आपण आमच्या दुकानातून केलेल्या खरेदीबद्दल मनःपूर्वक धन्यवाद! 🙏\n\n` +

            `आपले बिल PDF स्वरूपात सोबत पाठवले आहे.\n\n` +

            `🧾 *बिलाचा तपशील*\n\n` +

            `▪️ बिल क्रमांक: ${bill.bill_number}\n` +
            `▪️ बिल तारीख: ${billDate}\n` +
            `▪️ एकूण बिल रक्कम: ₹${Number(bill.grand_total || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}\n` +
            `▪️ जमा रक्कम: ₹${Number(bill.paid_amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}\n` +
            `▪️ बाकी रक्कम: ₹${Number(bill.due_amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}\n\n` +

            `कृपया सोबत दिलेली बिलाची PDF तपासून घ्यावी.\n\n` +

            `धन्यवाद! 🙏\n\n` +

            `आपले विश्वासू,\n` +
            `💎 *प्रणाली ज्वेलर्स*\n` +
            `📍 दिघंची, महाराष्ट्र\n` +
            `📞 9421124579`;

        await saveOutboundMessage({
            phone: normalizedRecipientPhone,
            customerName: bill.customer_name,
            whatsappMessageId: result.messageId,
            messageType: "DOCUMENT",
            messageText,
            mediaId: result.mediaId,
            mediaMimeType: "application/pdf",
            mediaFilename: filename,
            mediaCaption: `Bill ${bill.bill_number}`,
            messageStatus: "SENT"
        });

        return res.status(200).json({
            success: true,
            message: "Bill PDF sent and saved in WhatsApp chat history.",
            messageId: result.messageId,
            billNumber: bill.bill_number
        });

    } catch (error) {
        console.error(
            "WhatsApp Bill PDF Error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: error.message ||
                "Failed to send bill PDF through WhatsApp."
        });
    }
};

// ==========================================
// EXPORTS
// ==========================================

module.exports = {
    sendWhatsAppDueReminder,
    sendWhatsAppBillPdf
};