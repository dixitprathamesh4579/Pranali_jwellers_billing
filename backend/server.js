const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const jwt = require("jsonwebtoken");

require("dotenv").config();

const whatsappRoutes = require("./routes/whatsappRoutes");

const {
    processWhatsAppWebhook
} = require("./services/whatsappWebhookService");

const pool = require("./config/db");

const {
    sendOtpEmail
} = require("./services/emailService");

const shBillRoutes = require("./routes/shBillRoutes");
const giRoutes = require("./routes/giRoutes");
const dailyAccountsRoutes = require("./routes/dailyAccountsRoutes");


// ======================================
// 0. CHECK ENVIRONMENT VARIABLES
// ======================================

if (!process.env.JWT_SECRET) {
    console.error("FATAL ERROR: JWT_SECRET is not configured.");
    process.exit(1);
}


// ======================================
// EXPRESS APP CONFIGURATION
// ======================================

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
    helmet({
        crossOriginResourcePolicy: {
            policy: "cross-origin"
        }
    })
);


// ======================================
// 1. CORS CONFIGURATION
// ======================================

const envOrigins = String(
    process.env.CORS_ALLOWED_ORIGINS || ""
)
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);

const allowedOrigins = [
    "http://localhost:5173",
    "http://localhost:3000",
    "https://localhost",
    "http://localhost",
    "capacitor://localhost",
    "https://pranali-jwellers-billing.dixitprathamesh4579.workers.dev",
    ...envOrigins
];

const corsOptions = {
    origin: (origin, callback) => {

        // Allow requests without an Origin header
        // such as Postman and server-to-server requests.

        if (!origin) {
            return callback(null, true);
        }

        // Allow only trusted frontend domains.

        if (allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        console.warn("Blocked CORS origin:", origin);

        return callback(
            new Error("Not allowed by CORS")
        );
    },

    methods: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS"
    ],

    allowedHeaders: [
        "Content-Type",
        "Authorization"
    ],

    credentials: true,

    optionsSuccessStatus: 204,

    // Cache successful preflight requests
    // for up to 10 minutes.

    maxAge: 600
};

// IMPORTANT:
// CORS must be applied before rate limiters,
// authentication middleware and API routes.

app.use(cors(corsOptions));


// ======================================
// 2. RATE LIMITING
// ======================================

// Limit OTP sending requests.

const sendOtpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    max: 5,

    standardHeaders: true,

    legacyHeaders: false,

    message: {
        message:
            "Too many OTP requests. Please try again after 15 minutes."
    }
});


// Limit OTP verification attempts.

const verifyOtpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    max: 10,

    standardHeaders: true,

    legacyHeaders: false,

    message: {
        message:
            "Too many verification attempts. Please try again later."
    }
});


// General API rate limiter.

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    max: 300,

    standardHeaders: true,

    legacyHeaders: false,

    skip: (req) =>
        req.path === "/whatsapp/webhook"
});

app.use("/api", apiLimiter);


// ======================================
// 3. BODY PARSING
// ======================================

app.use(
    express.json({
        verify: (req, res, buf) => {

            // Preserve original request body
            // for WhatsApp signature verification.

            req.rawBody = Buffer.from(buf);
        }
    })
);

app.use(
    express.urlencoded({
        extended: true
    })
);


// ======================================
// 4. REQUEST LOGGING
// ======================================

if (process.env.NODE_ENV !== "production") {

    app.use((req, res, next) => {

        console.log(
            `${req.method} ${req.url}`
        );

        next();
    });
}


// ======================================
// 5. API ROUTES
// ======================================

app.use(
    "/api/whatsapp",
    whatsappRoutes
);

app.use(
    "/api/daily-accounts",
    dailyAccountsRoutes
);

app.use(
    "/api/sh-bills",
    shBillRoutes
);

app.use(
    "/api/gi",
    giRoutes
);


// ======================================
// 6. OTP CONFIGURATION
// ======================================

// In-memory OTP storage.

const otpStore = new Map();

const OTP_RESEND_COOLDOWN_MS =
    30 * 1000;

const OTP_EXPIRY_MS =
    5 * 60 * 1000;


// Automatically remove expired OTPs.

setInterval(() => {

    const now = Date.now();

    for (const [email, record] of otpStore.entries()) {

        if (now > record.expiresAt) {
            otpStore.delete(email);
        }
    }

}, 5 * 60 * 1000).unref();


// Generate secure six-digit OTP.

function generateOTP() {

    return crypto
        .randomInt(100000, 1000000)
        .toString();
}


// ======================================
// 7. SEND OTP API
// ======================================

app.post(
    "/api/auth/send-otp",

    sendOtpLimiter,

    async (req, res) => {

        try {

            const email = String(
                req.body?.email || ""
            )
                .trim()
                .toLowerCase();

            // Validate email.

            if (!email || email.length > 255) {

                return res.status(400).json({
                    message:
                        "Please provide a valid email address."
                });
            }

            // Check authorized user.

            const [users] = await pool.execute(
                `
                SELECT id
                FROM authorized_users
                WHERE email = ?
                AND is_active = TRUE
                LIMIT 1
                `,
                [email]
            );

            if (users.length === 0) {

                return res.status(403).json({
                    message:
                        "This email is not authorized."
                });
            }

            // Prevent repeated OTP requests.

            const existingOtp =
                otpStore.get(email);

            if (
                existingOtp &&
                existingOtp.sentAt &&
                Date.now() - existingOtp.sentAt <
                    OTP_RESEND_COOLDOWN_MS
            ) {

                return res.status(429).json({
                    message:
                        "Please wait 30 seconds before requesting another OTP."
                });
            }

            // Generate OTP.

            const otp = generateOTP();

            // Store OTP temporarily.

            otpStore.set(email, {
                otp: otp,

                sentAt: Date.now(),

                expiresAt:
                    Date.now() + OTP_EXPIRY_MS,

                attempts: 0
            });

            // Send OTP through email.

            try {

                await sendOtpEmail(email, otp);

            } catch (emailError) {

                otpStore.delete(email);

                console.error(
                    "Email delivery failed:",
                    emailError.message
                );

                return res.status(502).json({
                    message:
                        "Unable to send OTP. Please try again later."
                });
            }

            return res.status(200).json({
                message: "OTP sent successfully."
            });

        } catch (error) {

            console.error(
                "Send OTP error:",
                error.message
            );

            return res.status(500).json({
                message:
                    "An internal server error occurred."
            });
        }
    }
);


// ======================================
// 8. VERIFY OTP API
// ======================================

app.post(
    "/api/auth/verify-otp",

    verifyOtpLimiter,

    async (req, res) => {

        try {

            const email = String(
                req.body?.email || ""
            )
                .trim()
                .toLowerCase();

            const otp = String(
                req.body?.otp || ""
            );

            // Validate input.

            if (
                !email ||
                !/^\d{6}$/.test(otp)
            ) {

                return res.status(400).json({
                    message:
                        "Please enter your email and six-digit OTP."
                });
            }

            const record = otpStore.get(email);

            // Check OTP existence.

            if (!record) {

                return res.status(400).json({
                    message:
                        "OTP not found. Please request a new OTP."
                });
            }

            // Check OTP expiration.

            if (Date.now() > record.expiresAt) {

                otpStore.delete(email);

                return res.status(400).json({
                    message:
                        "OTP has expired. Please request a new OTP."
                });
            }

            // Limit incorrect attempts.

            if (record.attempts >= 5) {

                otpStore.delete(email);

                return res.status(429).json({
                    message:
                        "Too many incorrect attempts. Request a new OTP."
                });
            }

            // Secure OTP comparison.

            const suppliedOtpBuffer =
                Buffer.from(otp, "utf8");

            const storedOtpBuffer =
                Buffer.from(
                    String(record.otp),
                    "utf8"
                );

            const otpMatches =
                suppliedOtpBuffer.length ===
                    storedOtpBuffer.length &&
                crypto.timingSafeEqual(
                    suppliedOtpBuffer,
                    storedOtpBuffer
                );

            if (!otpMatches) {

                record.attempts += 1;

                return res.status(400).json({
                    message: "Incorrect OTP."
                });
            }

            // Recheck user authorization.

            const [users] = await pool.execute(
                `
                SELECT id
                FROM authorized_users
                WHERE email = ?
                AND is_active = TRUE
                LIMIT 1
                `,
                [email]
            );

            if (users.length === 0) {

                otpStore.delete(email);

                return res.status(403).json({
                    message:
                        "This email is not authorized."
                });
            }

            // OTP must be single-use.

            otpStore.delete(email);

            // Generate JWT valid for 24 hours.

            const token = jwt.sign(
                {
                    userId: users[0].id,

                    email: email
                },

                process.env.JWT_SECRET,

                {
                    expiresIn: "24h"
                }
            );

            return res.status(200).json({

                message:
                    "OTP verified successfully.",

                authenticated: true,

                token: token,

                expiresIn: 86400,

                user: {
                    id: users[0].id,

                    email: email
                }
            });

        } catch (error) {

            console.error(
                "Verify OTP error:",
                error.message
            );

            return res.status(500).json({
                message:
                    "An internal server error occurred."
            });
        }
    }
);


// ======================================
// 9. CHECK LOGIN SESSION
// ======================================

app.get(
    "/api/auth/me",

    async (req, res) => {

        try {

            const authHeader =
                req.headers.authorization;

            if (
                !authHeader ||
                !authHeader.startsWith("Bearer ")
            ) {

                return res.status(401).json({

                    authenticated: false,

                    message: "No token provided"
                });
            }

            const token =
                authHeader.split(" ")[1];

            // Verify JWT token.

            const decoded = jwt.verify(
                token,
                process.env.JWT_SECRET
            );

            // Check whether user is still active.

            const [users] = await pool.execute(
                `
                SELECT id, email
                FROM authorized_users
                WHERE id = ?
                AND is_active = TRUE
                LIMIT 1
                `,
                [decoded.userId]
            );

            if (users.length === 0) {

                return res.status(401).json({

                    authenticated: false,

                    message:
                        "User is not authorized"
                });
            }

            return res.status(200).json({

                authenticated: true,

                user: users[0]
            });

        } catch (error) {

            return res.status(401).json({

                authenticated: false,

                message:
                    "Session expired or invalid"
            });
        }
    }
);


// ======================================
// 10. WHATSAPP WEBHOOK VERIFICATION
// ======================================

app.get(
    "/api/whatsapp/webhook",

    (req, res) => {

        const mode =
            req.query["hub.mode"];

        const token =
            req.query["hub.verify_token"];

        const challenge =
            req.query["hub.challenge"];

        const verifyToken =
            process.env.WHATSAPP_VERIFY_TOKEN;

        if (!verifyToken) {

            console.error(
                "WHATSAPP_VERIFY_TOKEN is not configured."
            );

            return res.sendStatus(500);
        }

        if (
            mode === "subscribe" &&
            token === verifyToken
        ) {

            console.log(
                "WhatsApp webhook verified successfully."
            );

            return res.status(200).send(challenge);
        }

        console.warn(
            "WhatsApp webhook verification failed."
        );

        return res.sendStatus(403);
    }
);


// ======================================
// 11. WHATSAPP WEBHOOK EVENTS
// ======================================

app.post(
    "/api/whatsapp/webhook",

    async (req, res) => {

        try {

            const appSecret =
                process.env.WHATSAPP_APP_SECRET;

            if (!appSecret) {

                console.error(
                    "WHATSAPP_APP_SECRET is not configured."
                );

                return res.sendStatus(500);
            }

            const signature =
                req.headers["x-hub-signature-256"];

            if (!signature || !req.rawBody) {

                return res.sendStatus(401);
            }

            // Generate expected signature.

            const expectedSignature =
                "sha256=" +
                crypto
                    .createHmac(
                        "sha256",
                        appSecret
                    )
                    .update(req.rawBody)
                    .digest("hex");

            const receivedBuffer =
                Buffer.from(signature);

            const expectedBuffer =
                Buffer.from(expectedSignature);

            // Secure signature verification.

            if (
                receivedBuffer.length !==
                    expectedBuffer.length ||
                !crypto.timingSafeEqual(
                    receivedBuffer,
                    expectedBuffer
                )
            ) {

                console.warn(
                    "Invalid WhatsApp webhook signature."
                );

                return res.sendStatus(401);
            }

            // Process incoming WhatsApp messages.

            await processWhatsAppWebhook(req.body);

            return res.sendStatus(200);

        } catch (error) {

            console.error(
                "WhatsApp webhook processing error:",
                error
            );

            // Return 500 so Meta can retry.

            return res.sendStatus(500);
        }
    }
);


// ======================================
// 12. HEALTH CHECK API
// ======================================

app.get(
    "/api/health",

    (req, res) => {

        return res.status(200).json({

            success: true,

            message:
                "Backend server is running",

            timestamp:
                new Date().toISOString()
        });
    }
);


// ======================================
// 13. GLOBAL ERROR HANDLING
// ======================================

app.use(
    (err, req, res, next) => {

        // Handle CORS errors separately.

        if (err.message === "Not allowed by CORS") {

            console.warn(
                "CORS error:",
                req.headers.origin
            );

            return res.status(403).json({

                success: false,

                message:
                    "Origin not allowed by CORS"
            });
        }

        // Handle other server errors.

        console.error(
            "Server error:",
            err
        );

        return res
            .status(err.status || 500)
            .json({

                success: false,

                message:
                    "Internal server error"
            });
    }
);


// ======================================
// 14. START SERVER
// ======================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {

    console.log(
        `Backend running on port ${PORT}`
    );

    console.log(
        "CORS configured successfully."
    );
});