const pool = require("../config/db");
const PDFDocument = require("pdfkit");

// ==========================================
// CONSTANTS
// ==========================================

const TRANSACTION_TYPES = ["CREDIT", "DEBIT"];

const CATEGORIES = {
    CREDIT: ["SALES", "INCOME", "OTHERS"],
    DEBIT: ["INVESTMENT", "EXPENSES", "OTHERS"]
};


// ==========================================
// VALIDATION
// ==========================================

const validateTransaction = (data) => {

    const {
        transaction_date,
        amount,
        transaction_type,
        reason,
        e_type
    } = data;

    // Validate date
    if (
        !transaction_date ||
        !/^\d{4}-\d{2}-\d{2}$/.test(transaction_date) ||
        !Number.isFinite(Date.parse(`${transaction_date}T00:00:00Z`)) ||
        new Date(`${transaction_date}T00:00:00Z`)
            .toISOString()
            .slice(0, 10) !== transaction_date
    ) {
        return "Please provide a valid transaction date.";
    }

    // Validate amount
    if (
        amount === undefined ||
        amount === null ||
        amount === "" ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) <= 0
    ) {
        return "Please enter a valid amount greater than zero.";
    }

    // Validate transaction type
    if (!TRANSACTION_TYPES.includes(transaction_type)) {
        return "Invalid transaction type.";
    }

    // Validate category
    if (!CATEGORIES[transaction_type].includes(e_type)) {
        return "Invalid transaction category for selected transaction type.";
    }

    // Validate reason
    if (
        reason !== undefined &&
        reason !== null &&
        typeof reason !== "string"
    ) {
        return "Invalid transaction reason.";
    }

    if (reason && reason.trim().length > 255) {
        return "Transaction reason cannot exceed 255 characters.";
    }

    return null;
};


// ==========================================
// CREATE TRANSACTION
// POST /api/daily-accounts
// ==========================================

const createTransaction = async (req, res) => {

    try {

        const {
            transaction_date,
            amount,
            transaction_type,
            reason,
            e_type
        } = req.body;

        const validationError = validateTransaction(req.body);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        const [result] = await pool.execute(
            `INSERT INTO daily_transactions
            (
                transaction_date,
                amount,
                transaction_type,
                reason,
                e_type
            )
            VALUES (?, ?, ?, ?, ?)`,
            [
                transaction_date,
                Number(amount),
                transaction_type,
                reason ? reason.trim() : null,
                e_type
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Transaction created successfully.",
            transactionId: result.insertId
        });

    } catch (error) {

        console.error("Create Transaction Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to create transaction."
        });

    }

};


// ==========================================
// GET ALL TRANSACTIONS
// GET /api/daily-accounts
// ==========================================

const getTransactions = async (req, res) => {

    try {

        const [transactions] = await pool.execute(
            `SELECT
                id,
                transaction_date,
                amount,
                transaction_type,
                reason,
                e_type
             FROM daily_transactions
             ORDER BY transaction_date DESC, id DESC`
        );

        return res.status(200).json({
            success: true,
            transactions
        });

    } catch (error) {

        console.error("Get Transactions Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch transactions."
        });

    }

};


// ==========================================
// UPDATE TRANSACTION
// PUT /api/daily-accounts/:id
// ==========================================

const updateTransaction = async (req, res) => {

    try {

        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid transaction ID."
            });
        }

        const {
            transaction_date,
            amount,
            transaction_type,
            reason,
            e_type
        } = req.body;

        const validationError = validateTransaction(req.body);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        // Check whether transaction exists
        const [existing] = await pool.execute(
            `SELECT id
             FROM daily_transactions
             WHERE id = ?
             LIMIT 1`,
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Transaction not found."
            });
        }

        await pool.execute(
            `UPDATE daily_transactions
             SET
                transaction_date = ?,
                amount = ?,
                transaction_type = ?,
                reason = ?,
                e_type = ?
             WHERE id = ?`,
            [
                transaction_date,
                Number(amount),
                transaction_type,
                reason ? reason.trim() : null,
                e_type,
                id
            ]
        );

        return res.status(200).json({
            success: true,
            message: "Transaction updated successfully."
        });

    } catch (error) {

        console.error("Update Transaction Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update transaction."
        });

    }

};


// ==========================================
// DELETE TRANSACTION
// DELETE /api/daily-accounts/:id
// ==========================================

const deleteTransaction = async (req, res) => {

    try {

        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid transaction ID."
            });
        }

        const [result] = await pool.execute(
            `DELETE FROM daily_transactions
             WHERE id = ?`,
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Transaction not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Transaction deleted successfully."
        });

    } catch (error) {

        console.error("Delete Transaction Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete transaction."
        });

    }

};


// ==========================================
// MONTHLY SUMMARY
// GET /api/daily-accounts/summary/monthly
// ==========================================

const getMonthlySummary = async (req, res) => {

    try {

        const month = Number(req.query.month);
        const year = Number(req.query.year);

        // Validate month and year
        if (
            !Number.isInteger(month) ||
            month < 1 ||
            month > 12 ||
            !Number.isInteger(year) ||
            year < 2000 ||
            year > 9999
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid month and year."
            });
        }

        // Calculate first and last date of selected month
        const startDate =
            `${year}-${String(month).padStart(2, "0")}-01`;

        const endDate =
            `${year}-${String(month).padStart(2, "0")}-` +
            String(new Date(Date.UTC(year, month, 0)).getUTCDate())
                .padStart(2, "0");

        const [rows] = await pool.execute(
            `SELECT

                COALESCE(
                    SUM(
                        CASE
                            WHEN transaction_type = 'CREDIT'
                            THEN amount
                            ELSE 0
                        END
                    ), 0
                ) AS totalCredit,

                COALESCE(
                    SUM(
                        CASE
                            WHEN transaction_type = 'DEBIT'
                            THEN amount
                            ELSE 0
                        END
                    ), 0
                ) AS totalDebit

             FROM daily_transactions

             WHERE transaction_date >= ?
             AND transaction_date < DATE_ADD(?, INTERVAL 1 DAY)`,
            [
                startDate,
                endDate
            ]
        );

        const totalCredit = Number(rows[0].totalCredit);
        const totalDebit = Number(rows[0].totalDebit);

        const netBalance = totalCredit - totalDebit;

        return res.status(200).json({
            success: true,
            month,
            year,
            totalCredit,
            totalDebit,
            netBalance
        });

    } catch (error) {

        console.error("Monthly Summary Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch monthly summary."
        });

    }

};



// Download a monthly or calendar-year transaction report.
const downloadReport = async (req, res) => {
    try {


        const year = Number(req.query.year);

        const month =
            req.query.month === undefined
                ? null
                : Number(req.query.month);

        // Validate reporting period
        if (
            !Number.isInteger(year) ||
            year < 2026 ||
            year > 3000 ||
            (
                month !== null &&
                (
                    !Number.isInteger(month) ||
                    month < 1 ||
                    month > 12
                )
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid month and year.(year > 2026)"
            });
        }

        const monthNames = [
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December"
        ];

        const startMonth = month || 1;

        const startDate =
            `${year}-${String(startMonth).padStart(2, "0")}-01`;

        let endDate;

        if (month === null || month === 12) {
            endDate = `${year + 1}-01-01`;
        } else {
            endDate =
                `${year}-${String(month + 1).padStart(2, "0")}-01`;
        }

        // Fetch all transactions for selected period
        const [rows] = await pool.execute(
            `SELECT
                id,
                DATE_FORMAT(transaction_date, '%Y-%m-%d')
                    AS transaction_date,
                amount,
                transaction_type,
                e_type,
                reason
             FROM daily_transactions
             WHERE transaction_date >= ?
             AND transaction_date < ?
             ORDER BY transaction_date ASC, id ASC`,
            [startDate, endDate]
        );
        if (rows.length === 0) {
            const monthNames = [
                "January",
                "February",
                "March",
                "April",
                "May",
                "June",
                "July",
                "August",
                "September",
                "October",
                "November",
                "December",
            ];

            const message = month
                ? `No records found for ${monthNames[Number(month) - 1]} ${year}.`
                : `No records found for the year ${year}.`;

            return res.status(404).json({
                success: false,
                message,
            });
        }

        // Prepare all 12 months
        const monthlyData = monthNames.map(name => ({
            name,
            credit: 0,
            debit: 0
        }));

        // Calculate monthly credit and debit
        rows.forEach(transaction => {
            const transactionMonth =
                Number(transaction.transaction_date.slice(5, 7)) - 1;

            const amount = Number(transaction.amount || 0);

            if (transaction.transaction_type === "CREDIT") {
                monthlyData[transactionMonth].credit += amount;
            }

            if (transaction.transaction_type === "DEBIT") {
                monthlyData[transactionMonth].debit += amount;
            }
        });

        // Monthly report = one month
        // Yearly report = all twelve months
        const selectedMonths =
            month === null
                ? monthlyData
                : [monthlyData[month - 1]];

        const totalCredit = selectedMonths.reduce(
            (sum, item) => sum + item.credit,
            0
        );

        const totalDebit = selectedMonths.reduce(
            (sum, item) => sum + item.debit,
            0
        );

        const netBalance = totalCredit - totalDebit;

        const reportPeriod =
            month === null
                ? `${year}`
                : `${monthNames[month - 1]} ${year}`;

        const fileName =
            month === null
                ? `daily-accounts-${year}.pdf`
                : `daily-accounts-${year}-${String(month).padStart(2, "0")}.pdf`;

        // Format amount in Indian currency style.
        // Rs. is used for compatibility with built-in PDF fonts.
        const formatMoney = value =>
            `Rs. ${Number(value || 0).toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            })}`;

        const formatDate = value => {
            const [yyyy, mm, dd] = value.split("-");
            return `${dd}-${mm}-${yyyy}`;
        };

        const cleanText = value =>
            String(value || "-")
                .replace(/[^\x20-\x7E]/g, "?");

        // Create PDF
        const doc = new PDFDocument({
            size: "A4",
            margin: 40,
            info: {
                Title: `Daily Accounts Report - ${reportPeriod}`,
                Author: "Pranali Jewellers"
            }
        });

        // Theme colors
        const NAVY = "#192d4d";
        const GOLD = "#bd9144";
        const TEXT = "#26364d";
        const BORDER = "#dce3ec";
        const LIGHT = "#f7f5f0";
        const WHITE = "#ffffff";

        const left = 40;
        const width = doc.page.width - 80;
        const bottom = doc.page.height - 40;

        let y = 40;
        let pageNumber = 0;

        // PDF page heading
        function addReportHeader(firstPage = false) {
            if (!firstPage) {
                doc.addPage();
            }

            pageNumber++;
            y = 40;

            const headerHeight = firstPage ? 72 : 45;

            doc.rect(
                left,
                y,
                width,
                headerHeight
            ).fill(NAVY);

            doc.rect(
                left,
                y,
                4,
                headerHeight
            ).fill(GOLD);

            doc.fillColor(WHITE)
                .font("Helvetica-Bold")
                .fontSize(firstPage ? 22 : 14)
                .text(
                    "PRANALI JEWELLERS",
                    left + 15,
                    y + 10,
                    { width: width - 30 }
                );

            doc.fillColor("#f4d69a")
                .font("Helvetica")
                .fontSize(10)
                .text(
                    firstPage
                        ? `DAILY ACCOUNTS REPORT | ${reportPeriod}`
                        : `${reportPeriod} | Continued`,
                    left + 15,
                    y + (firstPage ? 45 : 28),
                    { width: width - 30 }
                );

            y += headerHeight + 18;

            doc.fillColor(TEXT);
        }

        // Section title
        function addSection(title) {
            if (y + 35 > bottom) {
                addReportHeader();
            }

            doc.fillColor(NAVY)
                .font("Helvetica-Bold")
                .fontSize(13)
                .text(title, left, y, { width });

            y += 24;
        }

        // Reusable table function
        function drawTable(headers, columnWidths, records, aligns = []) {

            function drawRow(cells, isHeader = false, isTotal = false) {

                const font =
                    isHeader || isTotal
                        ? "Helvetica-Bold"
                        : "Helvetica";

                doc.font(font).fontSize(9);

                const rowHeight = Math.max(
                    26,
                    ...cells.map((value, index) =>
                        doc.heightOfString(String(value), {
                            width: columnWidths[index] - 12
                        }) + 12
                    )
                );

                // Start new page if row does not fit
                if (y + rowHeight > bottom) {
                    addReportHeader();

                    if (!isHeader) {
                        drawRow(headers, true);
                    }
                }

                let x = left;

                cells.forEach((value, index) => {

                    const background = isHeader
                        ? NAVY
                        : isTotal
                            ? LIGHT
                            : WHITE;

                    doc.rect(
                        x,
                        y,
                        columnWidths[index],
                        rowHeight
                    ).fillAndStroke(background, BORDER);

                    doc.fillColor(isHeader ? WHITE : TEXT)
                        .font(font)
                        .fontSize(9)
                        .text(
                            String(value),
                            x + 6,
                            y + 6,
                            {
                                width: columnWidths[index] - 12,
                                height: rowHeight - 10,
                                align: aligns[index] || "left"
                            }
                        );

                    x += columnWidths[index];
                });

                y += rowHeight;
            }

            // Table heading
            drawRow(headers, true);

            // Table rows
            records.forEach(record => {
                drawRow(
                    record.cells,
                    false,
                    Boolean(record.total)
                );
            });

            y += 20;
        }

        // Start first page
        addReportHeader(true);

        // =====================================
        // MONTHLY / YEARLY SUMMARY TABLE
        // =====================================

        addSection(
            month === null
                ? "MONTHLY SUMMARY - ALL 12 MONTHS"
                : "MONTHLY ACCOUNT SUMMARY"
        );

        const summaryRows = selectedMonths.map(item => ({
            cells: [
                item.name,
                formatMoney(item.credit),
                formatMoney(item.debit),
                formatMoney(item.credit - item.debit)
            ]
        }));

        // Add final total row
        summaryRows.push({
            total: true,
            cells: [
                month === null
                    ? "YEAR TOTAL"
                    : "MONTH TOTAL",
                formatMoney(totalCredit),
                formatMoney(totalDebit),
                formatMoney(netBalance)
            ]
        });

        drawTable(
            [
                "Month",
                "Total Credit",
                "Total Debit",
                "Net Balance"
            ],
            [125, 130, 130, width - 385],
            summaryRows,
            ["left", "right", "right", "right"]
        );

        // =====================================
        // TRANSACTION HISTORY TABLE
        // =====================================

        addSection(
            `TRANSACTION HISTORY (${rows.length} RECORDS)`
        );

        const transactionRows = rows.map(transaction => ({
            cells: [
                formatDate(transaction.transaction_date),
                cleanText(transaction.transaction_type),
                cleanText(transaction.e_type),
                formatMoney(transaction.amount),
                cleanText(transaction.reason)
            ]
        }));

        // Display message when no records exist
        if (transactionRows.length === 0) {
            transactionRows.push({
                cells: [
                    "No transactions found",
                    "",
                    "",
                    "",
                    ""
                ]
            });
        }

        drawTable(
            [
                "Date",
                "Type",
                "Category",
                "Amount",
                "Reason"
            ],
            [76, 60, 78, 90, width - 304],
            transactionRows,
            ["left", "left", "left", "right", "left"]
        );

        // Finish PDF
        res.setHeader(
            "Content-Type",
            "application/pdf"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${fileName}"`
        );

        doc.on("error", error => {
            console.error("PDF Stream Error:", error);
            res.destroy(error);
        });

        doc.pipe(res);
        doc.end();

    } catch (error) {
        console.error("Download Report Error:", error);

        if (!res.headersSent) {
            return res.status(500).json({
                success: false,
                message: "Failed to generate PDF report."
            });
        }

        res.destroy();
    }
};
// ==========================================
// EXPORT CONTROLLERS
// ==========================================

module.exports = {
    createTransaction,
    getTransactions,
    updateTransaction,
    deleteTransaction,
    getMonthlySummary,
    downloadReport
};