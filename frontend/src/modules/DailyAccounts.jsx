import { useCallback, useEffect, useMemo, useState } from "react";
import "./DailyAccounts.css";
import { apiFetch } from "../utils/api.js";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";
import { useToast } from "../components/ui/toastContext.js";

const emptyForm = () => ({
    transaction_date: new Date().toLocaleDateString("en-CA"),
    amount: "",
    transaction_type: "CREDIT",
    reason: "",
    e_type: "SALES",
});

const categories = {
    CREDIT: [
        { value: "SALES", label: "Sales" },
        { value: "INCOME", label: "Income" },
        { value: "OTHERS", label: "Others" },
    ],
    DEBIT: [
        { value: "INVESTMENT", label: "Investment" },
        { value: "EXPENSES", label: "Expenses" },
        { value: "OTHERS", label: "Others" },
    ],
};

const money = (value) =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(Number(value || 0));

const monthKey = (date) => {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export default function DailyAccounts() {
    const toast = useToast();
    const [transactions, setTransactions] = useState([]);
    const [summary, setSummary] = useState({ totalCredit: 0, totalDebit: 0, netBalance: 0 });
    // Daily Accounts overview month

    const [selectedMonth, setSelectedMonth] =
        useState(monthKey(new Date()));


    // PDF Report State

    const currentYear = Math.max(
        2026,
        new Date().getFullYear()
    );

    const currentMonth =
        new Date().getMonth() + 1;

    const [reportMonth, setReportMonth] =
        useState(currentMonth);

    const [monthlyYear, setMonthlyYear] =
        useState(currentYear);

    const [reportYear, setReportYear] =
        useState(currentYear);

    const [downloading, setDownloading] =
        useState(false);

    const [filter, setFilter] = useState("ALL");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(emptyForm());
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState("");

    const [year, month] = selectedMonth.split("-").map(Number);


    const fetchData = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [transactionsResponse, summaryResponse] = await Promise.all([
                apiFetch("/daily-accounts"),
                apiFetch(`/daily-accounts/summary/monthly?month=${month}&year=${year}`),
            ]);

            const transactionsData = await transactionsResponse.json();
            const summaryData = await summaryResponse.json();

            if (!transactionsResponse.ok || !transactionsData.success) {
                throw new Error(transactionsData.message || "Unable to load transactions.");
            }
            if (!summaryResponse.ok || !summaryData.success) {
                throw new Error(summaryData.message || "Unable to load monthly summary.");
            }

            setTransactions(transactionsData.transactions || []);
            setSummary({
                totalCredit: Number(summaryData.totalCredit || 0),
                totalDebit: Number(summaryData.totalDebit || 0),
                netBalance: Number(summaryData.netBalance || 0),
            });
        } catch (err) {
            setError(err.message || "Unable to connect to Daily Accounts API.");
        } finally {
            setLoading(false);
        }
    }, [month, year]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const visibleTransactions = useMemo(() => {
        return transactions.filter((item) => {
            const date = String(item.transaction_date || "").slice(0, 10);
            const inMonth = date.startsWith(selectedMonth);
            const matchesFilter = filter === "ALL" || item.transaction_type === filter;
            return inMonth && matchesFilter;
        });
    }, [transactions, selectedMonth, filter]);


    const downloadReport = async (type) => {

        const selectedYear =
            type === "monthly"
                ? Number(monthlyYear)
                : Number(reportYear);

        // Validate year

        if (
            !Number.isInteger(selectedYear) ||
            selectedYear < 2026 ||
            selectedYear > 9999
        ) {
            toast.error(
                "Please enter a year between 2026 and 9999"
            );
            return;
        }

        // Validate month

        if (
            type === "monthly" &&
            (
                !Number.isInteger(reportMonth) ||
                reportMonth < 1 ||
                reportMonth > 12
            )
        ) {
            toast.error(
                "Please select a valid month"
            );
            return;
        }
        try {

            setDownloading(true);

            let url =
                `/daily-accounts/report/pdf?year=${selectedYear}`;

            if (type === "monthly") {
                url += `&month=${reportMonth}`;
            }

            const response = await apiFetch(url);

            if (!response.ok) {

                let errorMessage = "Failed to download report.";

                try {
                    const data = await response.json();
                    errorMessage = data.message || errorMessage;
                } catch {
                    throw new Error(
                        error.message ||
                        "Failed to download PDF"
                    );
                }

                toast({
                    title: "Report unavailable",
                    description: errorMessage,
                    variant: "warning",
                });

                return;
            }

            const blob = await response.blob();

            const pdfUrl =
                window.URL.createObjectURL(blob);

            const link =
                document.createElement("a");

            link.href = pdfUrl;

            link.download =
                type === "monthly"
                    ? `Daily_Accounts_${reportMonth}_${selectedYear}.pdf`
                    : `Daily_Accounts_${selectedYear}.pdf`;

            document.body.appendChild(link);

            link.click();

            link.remove();

            window.URL.revokeObjectURL(pdfUrl);

            toast.success(
                "PDF downloaded successfully"
            );

        } catch (error) {

            console.error(
                "PDF Download Error:",
                error
            );

            toast.error(
                error.message ||
                "Failed to download PDF"
            );

        } finally {

            setDownloading(false);

        }
    };
    const openAddForm = () => {
        setEditingId(null);
        setForm(emptyForm());
        setShowForm(true);
    };

    const openEditForm = (item) => {
        setEditingId(item.id);
        setForm({
            transaction_date: String(item.transaction_date || "").slice(0, 10),
            amount: String(item.amount ?? ""),
            transaction_type: item.transaction_type,
            reason: item.reason || "",
            e_type: item.e_type,
        });
        setShowForm(true);
    };

    const handleTypeChange = (type) => {
        setForm((current) => ({
            ...current,
            transaction_type: type,
            e_type: categories[type][0].value,
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");

        try {
            const payload = {
                ...form,
                amount: Number(form.amount),
                reason: form.reason.trim() || null,
            };

            const response = await apiFetch(
                editingId
                    ? `/daily-accounts/${editingId}`
                    : "/daily-accounts",
                {
                    method: editingId ? "PUT" : "POST",
                    body: JSON.stringify(payload),
                }
            );

            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to save transaction.");
            }

            const wasEditing = Boolean(editingId);
            setShowForm(false);
            setEditingId(null);
            setForm(emptyForm());
            await fetchData();
            toast.success(
                wasEditing
                    ? "Transaction updated successfully."
                    : "Transaction added successfully."
            );
        } catch (err) {
            setError(err.message || "Unable to save transaction.");
        } finally {
            setSaving(false);
        }
    };

    const openDeleteConfirm = (item) => {
        setDeleteError("");
        setDeleteTarget(item);
    };

    const confirmDelete = async () => {
        if (!deleteTarget || deleting) return;

        setDeleting(true);
        setDeleteError("");
        setError("");
        try {
            const response = await apiFetch(`/daily-accounts/${deleteTarget.id}`, {
                method: "DELETE",
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to delete transaction.");
            }
            setDeleteTarget(null);
            await fetchData();
            toast.success("Transaction deleted successfully.");
        } catch (err) {
            setDeleteError(err.message || "Unable to delete transaction.");
        } finally {
            setDeleting(false);
        }
    };

    const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
    });

    return (
        <section className="da-page">
            <div className="da-heading">
                <div>
                    <span className="gi-eyebrow">PRANALI JEWELLERS</span>
                    <h2><em>Daily Accounts</em></h2>

                </div>

                <button className="da-primary-btn" onClick={openAddForm}>+ Add Transaction</button>
            </div>

            <div className="da-period-bar">
                <div>
                    <span className="da-eyebrow">MONTHLY OVERVIEW</span>
                    <h2>{monthLabel}</h2>
                </div>
                <input
                    aria-label="Select month"
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                />
            </div>
            <div className="da-summary-grid">

                <div className="da-summary-card">
                    <span>Total Credit</span>
                    <h3>{money(summary.totalCredit)}</h3>
                </div>

                <div className="da-summary-card">
                    <span>Total Debit</span>
                    <h3>{money(summary.totalDebit)}</h3>
                </div>

                <div className="da-summary-card">
                    <span>Net Balance</span>
                    <h3>{money(summary.netBalance)}</h3>
                </div>

            </div>

            {/* PDF REPORT SECTION */}

            <div className="pdf-report-section">

                <h3>Download PDF Reports</h3>

                <div className="pdf-report-grid">

                    {/* MONTHLY REPORT */}

                    <div className="pdf-report-card">

                        <h4>Monthly Report</h4>

                        <p>
                            Download selected month's transactions
                            and financial summary.
                        </p>

                        <div className="pdf-report-inputs">

                            {/* SELECT MONTH */}

                            <div className="pdf-input-group">

                                <label>Select Month</label>

                                <select
                                    value={reportMonth}
                                    onChange={(e) =>
                                        setReportMonth(
                                            Number(e.target.value)
                                        )
                                    }
                                >

                                    <option value={1}>January</option>

                                    <option value={2}>February</option>

                                    <option value={3}>March</option>

                                    <option value={4}>April</option>

                                    <option value={5}>May</option>

                                    <option value={6}>June</option>

                                    <option value={7}>July</option>

                                    <option value={8}>August</option>

                                    <option value={9}>September</option>

                                    <option value={10}>October</option>

                                    <option value={11}>November</option>

                                    <option value={12}>December</option>

                                </select>

                            </div>


                            {/* SELECT YEAR */}

                            <div className="pdf-input-group">

                                <label>Select Year</label>

                                <input
                                    type="number"
                                    min="2026"
                                    max="9999"
                                    placeholder="Enter Year"
                                    value={monthlyYear}
                                    onChange={(e) =>
                                        setMonthlyYear(
                                            e.target.value
                                        )
                                    }
                                />

                                <small>
                                    Minimum year: 2026
                                </small>

                            </div>

                        </div>


                        {/* DOWNLOAD MONTHLY PDF */}

                        <button
                            className="pdf-download-btn"
                            disabled={
                                downloading ||
                                !monthlyYear ||
                                Number(monthlyYear) < 2026 ||
                                Number(monthlyYear) > 9999
                            }
                            onClick={() =>
                                downloadReport("monthly")
                            }
                        >

                            {downloading
                                ? "Downloading..."
                                : "Download Monthly PDF"}

                        </button>

                    </div>


                    {/* YEARLY REPORT */}

                    <div className="pdf-report-card">

                        <h4>Yearly Report</h4>

                        <p>
                            Download complete yearly transactions,
                            monthly summaries and annual totals.
                        </p>

                        <div className="pdf-report-inputs">

                            {/* SELECT YEAR */}

                            <div className="pdf-input-group">

                                <label>Select Year</label>

                                <input
                                    type="number"
                                    min="2026"
                                    max="9999"
                                    placeholder="Enter Year"
                                    value={reportYear}
                                    onChange={(e) =>
                                        setReportYear(
                                            e.target.value
                                        )
                                    }
                                />

                                <small>
                                    Minimum year: 2026
                                </small>

                            </div>

                        </div>


                        {/* DOWNLOAD YEARLY PDF */}

                        <button
                            className="pdf-download-btn"
                            disabled={
                                downloading ||
                                !reportYear ||
                                Number(reportYear) < 2026 ||
                                Number(reportYear) > 9999
                            }
                            onClick={() =>
                                downloadReport("yearly")
                            }
                        >

                            {downloading
                                ? "Downloading..."
                                : "Download Yearly PDF"}

                        </button>

                    </div>

                </div>

            </div>
            {error && <div className="da-error" role="alert">{error}</div>}

            {showForm && (
                <div className="da-modal-backdrop">
                    <form className="da-modal" onSubmit={handleSubmit}>
                        <div className="da-modal-heading">
                            <h2>{editingId ? "Edit Transaction" : "Add Transaction"}</h2>
                            <button type="button" className="da-close-btn" onClick={() => setShowForm(false)}>×</button>
                        </div>

                        <label>
                            Date
                            <input
                                type="date"
                                value={form.transaction_date}
                                onChange={(e) => setForm({ ...form, transaction_date: e.target.value })}
                                required
                            />
                        </label>

                        <label>
                            Type
                            <select value={form.transaction_type} onChange={(e) => handleTypeChange(e.target.value)}>
                                <option value="CREDIT">CREDIT – Income / Sales</option>
                                <option value="DEBIT">DEBIT – Expenses / Investment</option>
                            </select>
                        </label>

                        <label>
                            E-Type
                            <select
                                value={form.e_type}
                                onChange={(e) => setForm({ ...form, e_type: e.target.value })}
                                required
                            >
                                {categories[form.transaction_type].map((category) => (
                                    <option key={category.value} value={category.value}>{category.label}</option>
                                ))}
                            </select>
                        </label>

                        <label>
                            Amount (₹)
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={form.amount}
                                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                                placeholder="Enter amount"
                                required
                            />
                        </label>

                        <label>
                            Reason
                            <textarea
                                rows="3"
                                maxLength="255"
                                value={form.reason}
                                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                                placeholder="Enter transaction reason (optional)"
                            />
                        </label>

                        <div className="da-form-actions">
                            <button type="button" className="da-secondary-btn" onClick={() => setShowForm(false)}>Cancel</button>
                            <button type="submit" className="da-primary-btn" disabled={saving}>
                                {saving ? "Saving..." : editingId ? "Update Transaction" : "Save Transaction"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="da-history-panel">
                <div className="da-history-heading">
                    <div>
                        <h2>Transaction Records</h2>
                        <p>{visibleTransactions.length} record(s) in {monthLabel}</p>
                    </div>
                    <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter transactions">
                        <option value="ALL">All Transactions</option>
                        <option value="CREDIT">Credit</option>
                        <option value="DEBIT">Debit</option>
                    </select>
                </div>

                <div className="da-table-wrap">
                    <table className="da-table">
                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Date</th>
                                <th>Amount</th>
                                <th>Type</th>
                                <th>Reason</th>
                                <th>E-Type</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr><td colSpan="7" className="da-empty">Loading transactions...</td></tr>
                            ) : visibleTransactions.length === 0 ? (
                                <tr><td colSpan="7" className="da-empty">No transactions found for this month.</td></tr>
                            ) : visibleTransactions.map((item) => (
                                <tr key={item.id}>
                                    <td>#{item.id}</td>
                                    <td>{String(item.transaction_date || "").slice(0, 10)}</td>
                                    <td className="da-amount">{money(item.amount)}</td>
                                    <td><span className={`da-badge ${item.transaction_type === "CREDIT" ? "credit" : "debit"}`}>{item.transaction_type}</span></td>
                                    <td>{item.reason || "—"}</td>
                                    <td>{String(item.e_type || "").replace("_", " ")}</td>
                                    <td>
                                        <div className="da-row-actions">
                                            <button type="button" onClick={() => openEditForm(item)}>Edit</button>
                                            <button type="button" className="delete" onClick={() => openDeleteConfirm(item)}>Delete</button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                title="Delete Transaction"
                subtitle={deleteTarget ? `Entry #${deleteTarget.id}` : ""}
                message="Permanently delete this transaction? This will recalculate your monthly overview and cannot be undone."
                details={
                    deleteTarget
                        ? [
                            { label: "Date", value: String(deleteTarget.transaction_date || "").slice(0, 10) },
                            { label: "Type", value: deleteTarget.transaction_type },
                            { label: "Category", value: String(deleteTarget.e_type || "").replace("_", " ") },
                            { label: "Amount", value: money(deleteTarget.amount) },
                            ...(deleteTarget.reason
                                ? [{ label: "Reason", value: deleteTarget.reason }]
                                : []),
                        ]
                        : []
                }
                confirmLabel={deleting ? "Deleting..." : "Permanently Delete"}
                tone="danger"
                loading={deleting}
                error={deleteError}
                onCancel={() => {
                    if (!deleting) {
                        setDeleteTarget(null);
                        setDeleteError("");
                    }
                }}
                onConfirm={confirmDelete}
            />
        </section>
    );
}
