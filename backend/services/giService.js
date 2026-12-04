// ==========================================
// GENERATE GI NUMBER
// ==========================================

const generateGINumber = async (connection) => {

    const [rows] = await connection.query(
        `SELECT last_number
         FROM gi_number_sequence
         WHERE id = 1
         FOR UPDATE`
    );

    if (rows.length === 0) {
        throw new Error("GI number sequence not initialized.");
    }

    const lastNumber = Number(rows[0].last_number);

    const nextNumber = lastNumber + 1;

    return `G-${nextNumber}`;
};


// ==========================================
// NORMALIZE DATE
// ==========================================

const toDateOnly = (value) => {

    if (value instanceof Date) {

        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, "0");
        const day = String(value.getDate()).padStart(2, "0");

        return `${year}-${month}-${day}`;
    }

    return String(value).slice(0, 10);
};


// ==========================================
// CALCULATE SIMPLE MONTHLY INTEREST
// ==========================================

const calculateGIInterest = (
    principal,
    rate,
    startDate,
    endDate = new Date()
) => {

    const amount = Number(principal);
    const monthlyRate = Number(rate);

    if (amount <= 0 || !startDate) {
        return {
            completedMonths: 0,
            remainingDays: 0,
            interest: 0
        };
    }

    const parseDate = (value) => {

        const dateString = toDateOnly(value);

        const [year, month, day] = dateString
            .split("-")
            .map(Number);

        return new Date(year, month - 1, day);
    };

    const start = parseDate(startDate);
    const end = parseDate(endDate);

    if (start > end) {
        return {
            completedMonths: 0,
            remainingDays: 0,
            interest: 0
        };
    }

    let completedMonths =
        (end.getFullYear() - start.getFullYear()) * 12 +
        end.getMonth() - start.getMonth();

    const getAnniversary = (months) => {

        const targetMonth = start.getMonth() + months;

        const year = start.getFullYear() +
            Math.floor(targetMonth / 12);

        const month = ((targetMonth % 12) + 12) % 12;

        const lastDay = new Date(
            year,
            month + 1,
            0
        ).getDate();

        return new Date(
            year,
            month,
            Math.min(start.getDate(), lastDay)
        );
    };

    let anniversary = getAnniversary(completedMonths);

    if (anniversary > end) {
        completedMonths--;
        anniversary = getAnniversary(completedMonths);
    }

    const remainingDays = Math.floor(
        (end - anniversary) / (1000 * 60 * 60 * 24)
    );

    const monthlyInterest = amount * (monthlyRate / 100);

    let interest = completedMonths * monthlyInterest;

    if (remainingDays > 0 && remainingDays < 15) {
        interest += monthlyInterest / 2;
    } else if (remainingDays >= 15) {
        interest += monthlyInterest;
    } else if (completedMonths === 0) {
        interest += monthlyInterest / 2;
    }

    return {
        completedMonths,
        remainingDays,
        interest: Number(interest.toFixed(2))
    };
};


// ==========================================
// CALCULATE BALANCE FROM PROVIDED TRANSACTIONS
// NO DATABASE QUERY REQUIRED
// ==========================================

// ==========================================
// CALCULATE BALANCE FROM TRANSACTIONS
// SUPPORTS HISTORICAL INTEREST TERMS
// AND PRINCIPAL ADJUSTMENTS
// ==========================================

const calculateGIBalanceFromTransactions = (
    account,
    transactions,
    asOfDate = new Date(),
    interestTerms = []
) => {

    let principal = Number(account.principal);

    let outstandingInterest = 0;

    const sortedTransactions = [...transactions].sort(
        (a, b) =>
            new Date(a.transaction_date) -
            new Date(b.transaction_date) ||
            Number(a.id) - Number(b.id)
    );

    const sortedTerms = [...interestTerms].sort(
        (a, b) =>
            new Date(a.effective_from) -
            new Date(b.effective_from) ||
            Number(a.id) - Number(b.id)
    );

    const initialTerm = sortedTerms[0] || {
        interest_rate: account.interest_rate,
        gi_date: account.gi_date
    };

    let activeRate = Number(initialTerm.interest_rate);

    let principalStartDate = toDateOnly(
        initialTerm.gi_date || account.gi_date
    );

    let accruedInterestSoFar = 0;

    const finalTimestamp = new Date(asOfDate).getTime();

    const events = [];

    // Add interest-term events
    // Initial term is already initialized above.
    // Only process subsequent interest-rate changes.

    sortedTerms.slice(1).forEach(term => {

        events.push({
            eventType: "TERM",
            timestamp: new Date(term.effective_from).getTime(),
            data: term
        });

    });

    // Add transaction events
    sortedTransactions.forEach(transaction => {

        events.push({
            eventType: "TRANSACTION",
            timestamp: new Date(
                transaction.transaction_date
            ).getTime(),
            data: transaction
        });

    });

    // Process events chronologically
    events.sort((a, b) => {

        if (a.timestamp !== b.timestamp) {
            return a.timestamp - b.timestamp;
        }

        // Apply term changes before transactions
        if (a.eventType !== b.eventType) {
            return a.eventType === "TERM" ? -1 : 1;
        }

        return Number(a.data.id || 0) -
            Number(b.data.id || 0);

    });

    for (const event of events) {

        if (event.timestamp > finalTimestamp) {
            break;
        }

        const eventDate = new Date(event.timestamp);

        const eventDateOnly = toDateOnly(eventDate);

        // Calculate interest using currently active terms
        const cumulativeInterest = calculateGIInterest(
            principal,
            activeRate,
            principalStartDate,
            eventDateOnly
        ).interest;

        const newInterest = Math.max(
            0,
            cumulativeInterest - accruedInterestSoFar
        );

        outstandingInterest += newInterest;

        accruedInterestSoFar = cumulativeInterest;

        // ======================================
        // INTEREST TERM CHANGE
        // ======================================

        if (event.eventType === "TERM") {

            const term = event.data;

            activeRate = Number(term.interest_rate);

            // New interest terms apply prospectively.
            principalStartDate = eventDateOnly;

            accruedInterestSoFar = 0;

            continue;
        }

        const transaction = event.data;

        // ======================================
        // DISBURSEMENT
        // ======================================

        if (
            transaction.transaction_type === "DISBURSEMENT"
        ) {
            continue;
        }

        // ======================================
        // INTEREST PAYMENT
        // ======================================

        const interestPaid = Number(
            transaction.interest_paid || 0
        );

        outstandingInterest = Math.max(
            0,
            outstandingInterest - interestPaid
        );

        // ======================================
        // PRINCIPAL PAYMENT / ADJUSTMENT
        // ======================================

        const principalPaid = Number(
            transaction.principal_paid || 0
        );

        if (principalPaid !== 0) {

            principal = Number(
                (principal - principalPaid).toFixed(2)
            );

            principal = Math.max(0, principal);

            // Restart interest calculation after
            // principal changes.
            principalStartDate = eventDateOnly;

            accruedInterestSoFar = 0;
        }

    }

    // ======================================
    // CALCULATE INTEREST UP TO FINAL DATE
    // ======================================

    const finalDate = toDateOnly(asOfDate);

    const finalCumulativeInterest = calculateGIInterest(
        principal,
        activeRate,
        principalStartDate,
        finalDate
    ).interest;

    const remainingAccruedInterest = Math.max(
        0,
        finalCumulativeInterest - accruedInterestSoFar
    );

    outstandingInterest += remainingAccruedInterest;

    outstandingInterest = Number(
        outstandingInterest.toFixed(2)
    );

    principal = Number(principal.toFixed(2));

    return {
        principal,
        interest: outstandingInterest,
        totalDue: Number(
            (principal + outstandingInterest).toFixed(2)
        )
    };

};

// ==========================================
// CALCULATE GI OUTSTANDING BALANCE
// ==========================================

const calculateGIBalance = async (
    connection,
    account,
    asOfDate = new Date(),
    preloadedTransactions = null,
    preloadedTerms = null
) => {

    let transactions = preloadedTransactions;
    let interestTerms = preloadedTerms;

    // Fetch transactions if not preloaded
    if (!Array.isArray(transactions)) {

        const [rows] = await connection.execute(
            `SELECT
                id,
                transaction_type,
                transaction_date,
                principal_paid,
                interest_paid

             FROM gi_transactions

             WHERE gi_account_id = ?

             ORDER BY transaction_date ASC, id ASC`,
            [account.id]
        );

        transactions = rows;
    }

    // Fetch historical interest terms if not preloaded
    if (!Array.isArray(interestTerms)) {

        const [rows] = await connection.execute(
            `SELECT
                id,
                interest_rate,
                gi_date,
                effective_from

             FROM gi_interest_terms

             WHERE gi_account_id = ?

             ORDER BY effective_from ASC, id ASC`,
            [account.id]
        );

        interestTerms = rows;
    }

    return calculateGIBalanceFromTransactions(
        account,
        transactions,
        asOfDate,
        interestTerms
    );

};

// ==========================================
// EXPORT FUNCTIONS
// ==========================================

module.exports = {
    generateGINumber,
    calculateGIInterest,
    calculateGIBalance,
    calculateGIBalanceFromTransactions
};