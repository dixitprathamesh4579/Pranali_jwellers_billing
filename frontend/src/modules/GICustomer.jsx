import { useState, useEffect } from "react";
import "./GICustomer.css";
import { apiFetch } from "../utils/api.js";
import { useToast } from "../components/ui/toastContext.js";

const makeEditGIItem = () => ({
    id: Date.now() + Math.random(),
    itemType: "Gold",
    itemName: "",
    purity: "",
    grossWeight: "",
    deductionWeight: "0",
    description: ""
});

function GICustomer() {
    const toast = useToast();
    const [search, setSearch] = useState("");
    const [activeFilter, setActiveFilter] = useState("ALL");


    const [customers, setCustomers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [selectedAccount, setSelectedAccount] = useState(null);
    const [paymentLoading, setPaymentLoading] = useState(false);
    const [paymentError, setPaymentError] = useState("");
    const [paymentReceipt, setPaymentReceipt] = useState(null);
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [viewCustomer, setViewCustomer] = useState(null);

    // Delete confirmation + numeric CAPTCHA
    const [deleteGI, setDeleteGI] = useState(null);
    const [deleteCaptcha, setDeleteCaptcha] = useState(null);
    const [captchaAnswer, setCaptchaAnswer] = useState("");
    const [captchaLoading, setCaptchaLoading] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [deleteError, setDeleteError] = useState("");

    const [paymentType, setPaymentType] = useState("INTEREST");
    const [paymentAmount, setPaymentAmount] = useState("");
    const [paymentDate, setPaymentDate] = useState(
        new Date().toISOString().split("T")[0]
    );
    const [paymentMethod, setPaymentMethod] = useState("CASH");
    const [paymentDescription, setPaymentDescription] = useState("");
    // ==========================================
    // EDIT GI ACCOUNT
    // ==========================================

    const [editGI, setEditGI] = useState(null);
    const [editForm, setEditForm] = useState(null);

    const [editLoading, setEditLoading] = useState(false);
    const [editSaving, setEditSaving] = useState(false);
    const [editError, setEditError] = useState("");
    const [editSuccess, setEditSuccess] = useState("");


    const getTodayDate = () => {
        const today = new Date();

        return [
            today.getFullYear(),
            String(today.getMonth() + 1).padStart(2, "0"),
            String(today.getDate()).padStart(2, "0")
        ].join("-");
    };

    const [paymentForm, setPaymentForm] = useState({
        amount: "",
        paymentDate: getTodayDate(),
        paymentMethod: "CASH",
        description: ""
    });

    const currency = (amount) =>
        new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2,
        }).format(Number(amount || 0));

    // FETCH GI CUSTOMERS FROM BACKEND
    const fetchCustomers = async () => {
        try {
            setLoading(true);
            setError("");

            const response = await apiFetch(
                `/gi/customers?search=${encodeURIComponent(search)}`
            );

            const data = await response.json();
            console.log("GI CUSTOMERS REFRESH RESPONSE:", data.customers);

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Failed to fetch GI customers."
                );
            }

            setCustomers(data.customers || []);

        } catch (err) {
            console.error("Fetch GI Customers Error:", err);
            setError(err.message || "Unable to connect to server.");

        } finally {
            setLoading(false);
        }
    };
    // ==========================================
    // LOAD GI ACCOUNT FOR EDITING
    // ==========================================

    const openEditGI = async (customer) => {
        try {
            setEditLoading(true);
            setEditError("");
            setEditSuccess("");
            setEditGI(customer);
            setEditForm(null);

            const response = await apiFetch(`/gi/${customer.gi_id}`, {
                cache: "no-store"
            });
            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to load GI account details."
                );
            }

            const account = data.account;

            if (!account) {
                throw new Error("GI account details not found.");
            }

            setEditForm({
                customer: {
                    name: account.customer?.name || "",
                    phone: account.customer?.phone || "",
                    address: account.customer?.address || "",
                    idReference: account.customer?.idReference || ""
                },

                items: (account.items || []).map((item) => ({
                    id: item.id || Date.now() + Math.random(),
                    itemType: item.item_type || "Gold",
                    itemName: item.item_name || "",
                    purity: item.purity || "",
                    grossWeight: String(item.gross_weight ?? ""),
                    deductionWeight: String(item.deduction_weight ?? "0"),
                    description: item.description || ""
                })),

                // This is the CURRENT outstanding principal,
                // not the original loan amount.
                principal: String(account.principal ?? ""),

                interestRate: String(account.interest_rate ?? "3"),

                girviDate: account.gi_date
                    ? String(account.gi_date).slice(0, 10)
                    : "",

                accountStatus: account.account_status
            });

        } catch (error) {
            console.error("Load GI Edit Error:", error);

            setEditError(
                error.message || "Unable to load account details."
            );

        } finally {
            setEditLoading(false);
        }
    };

    // ==========================================
    // UPDATE EDIT FORM
    // ==========================================

    const updateEditCustomer = (field, value) => {
        setEditForm((old) => ({
            ...old,
            customer: {
                ...old.customer,
                [field]: value
            }
        }));
    };

    const updateEditItem = (id, field, value) => {
        setEditForm((old) => ({
            ...old,
            items: old.items.map((item) =>
                item.id === id
                    ? { ...item, [field]: value }
                    : item
            )
        }));
    };

    const addEditItem = () => {
        setEditForm((old) => ({
            ...old,
            items: [...old.items, makeEditGIItem()]
        }));
    };

    const removeEditItem = (id) => {
        setEditForm((old) => ({
            ...old,
            items: old.items.length > 1
                ? old.items.filter((item) => item.id !== id)
                : old.items
        }));
    };
    // ==========================================
    // SAVE EDITED GI ACCOUNT
    // ==========================================

    const handleEditGISubmit = async (e) => {
        e.preventDefault();

        if (!editGI || !editForm || editSaving) return;

        setEditError("");
        setEditSuccess("");

        const { customer, items } = editForm;

        // Customer validation
        if (!customer.name.trim()) {
            setEditError("Please enter customer name.");
            return;
        }

        if (!/^\d{10}$/.test(customer.phone)) {
            setEditError("Please enter a valid 10-digit mobile number.");
            return;
        }

        // Item validation
        if (!items.length) {
            setEditError("At least one jewellery item is required.");
            return;
        }

        for (const item of items) {
            if (!item.grossWeight || Number(item.grossWeight) <= 0) {
                setEditError("Please enter valid gross weight for all items.");
                return;
            }

            if (
                Number(item.deductionWeight || 0) < 0 ||
                Number(item.deductionWeight || 0) >
                Number(item.grossWeight)
            ) {
                setEditError(
                    "Deduction weight cannot exceed gross weight."
                );
                return;
            }
        }

        const requestData = {
            customer: {
                name: customer.name.trim(),
                phone: customer.phone,
                address: customer.address,
                idReference: customer.idReference
            },

            items: items.map((item) => ({
                itemType: item.itemType,
                itemName: item.itemName,
                purity: item.purity,
                grossWeight: Number(item.grossWeight),
                deductionWeight: Number(item.deductionWeight || 0),
                description: item.description
            }))
        };

        // Financial fields are editable only for ACTIVE accounts.
        if (editForm.accountStatus === "ACTIVE") {

            if (!editForm.principal || Number(editForm.principal) <= 0) {
                setEditError("Please enter a valid outstanding principal.");
                return;
            }

            if (
                !editForm.interestRate ||
                Number(editForm.interestRate) <= 0
            ) {
                setEditError("Please select a valid interest rate.");
                return;
            }

            if (!editForm.girviDate) {
                setEditError("Please select GI date.");
                return;
            }

            requestData.principal = Number(editForm.principal);
            requestData.interestRate = Number(editForm.interestRate);
            requestData.girviDate = editForm.girviDate;
        }

        try {
            setEditSaving(true);

            const response = await apiFetch(`/gi/${editGI.gi_id}`, {
                method: "PUT",
                body: JSON.stringify(requestData)
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to update GI account."
                );
            }

            const updatedGINumber = editGI.gi_number;
            setEditSuccess("GI account updated successfully!");

            await fetchCustomers();

            setEditGI(null);
            setEditForm(null);

            toast.success(`GI account ${updatedGINumber} updated successfully.`);

        } catch (error) {
            console.error("Update GI Error:", error);

            setEditError(
                error.message || "Unable to update GI account."
            );

        } finally {
            setEditSaving(false);
        }
    };

    // FETCH DATA WHEN PAGE LOADS AND SEARCH CHANGES
    useEffect(() => {
        const delay = setTimeout(() => {
            fetchCustomers();
        }, 300);

        return () => clearTimeout(delay);
    }, [search]);

    // FILTER CUSTOMERS
    const filteredCustomers = customers.filter((customer) => {
        const matchesStatus =
            activeFilter === "ALL" ||
            customer.account_status === activeFilter;

        return matchesStatus;
    });

    // SUMMARY CALCULATIONS
    const activeCount = customers.filter(
        (customer) => customer.account_status === "ACTIVE"
    ).length;

    const completedCount = customers.filter(
        (customer) => customer.account_status === "COMPLETED"
    ).length;

    const totalPrincipal = customers.reduce(
        (total, customer) =>
            total + Number(customer.principal || 0),
        0
    );
    // OPEN DELETE CONFIRMATION AND LOAD A SERVER-SIGNED CAPTCHA
    const openDeleteGI = async (customer) => {
        try {
            setDeleteGI(customer);
            setDeleteCaptcha(null);
            setCaptchaAnswer("");
            setDeleteError("");
            setCaptchaLoading(true);

            const response = await apiFetch("/gi/delete-captcha");
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Unable to load CAPTCHA.");
            }

            setDeleteCaptcha(result);
        } catch (err) {
            setDeleteError(err.message || "Unable to load CAPTCHA.");
        } finally {
            setCaptchaLoading(false);
        }
    };

    // DELETE ONLY THE SELECTED GI ACCOUNT
    const handleDeleteGI = async (e) => {
        e.preventDefault();

        if (!deleteGI || !deleteCaptcha) return;

        const giId = Number(deleteGI.gi_id);

        // Validate GI ID before sending request
        if (!Number.isInteger(giId) || giId <= 0) {
            console.error("Invalid selected GI account:", deleteGI);

            setDeleteError(
                "Invalid GI account ID. Please close and reopen the delete window."
            );

            return;
        }

        if (!captchaAnswer.trim()) {
            setDeleteError("Enter the CAPTCHA answer to continue.");
            return;
        }

        try {
            setDeleteLoading(true);
            setDeleteError("");

            console.log("Deleting GI Account ID:", giId);

            const response = await apiFetch(`/gi/${giId}`, {
                method: "DELETE",
                body: JSON.stringify({
                    captchaToken: deleteCaptcha.token,
                    captchaAnswer: captchaAnswer.trim()
                })
            });

            const result = await response.json();

            console.log("GI DELETE RESPONSE:", result);

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Unable to delete GI account."
                );
            }

            const deletedGINumber = deleteGI.gi_number;
            setDeleteGI(null);
            setDeleteCaptcha(null);
            setCaptchaAnswer("");
            setDeleteError("");

            await fetchCustomers();

            toast.success(`GI account ${deletedGINumber} deleted successfully.`);

        } catch (err) {
            console.error("GI Delete Error:", err);

            setDeleteError(
                err.message || "GI account deletion failed."
            );

        } finally {
            setDeleteLoading(false);
        }
    };
    // OPEN PAYMENT MODAL
    const openPaymentModal = (customer) => {
        setSelectedCustomer(customer);
        setPaymentType("FULL_SETTLEMENT");
        setPaymentAmount("");
        setPaymentDate(new Date().toISOString().split("T")[0]);
        setPaymentMethod("CASH");
        setPaymentDescription("");
        setPaymentError("");
        setPaymentLoading(false);
        setShowPaymentModal(true);
    };
    //last paymeny date and amount


    // SUBMIT PAYMENT
    const handlePaymentSubmit = async (e) => {
        e.preventDefault();

        if (!paymentForm.amount || Number(paymentForm.amount) <= 0) {
            setPaymentError("Please enter a valid payment amount.");
            return;
        }

        try {
            setPaymentLoading(true);
            setPaymentError("");

            const response = await apiFetch("/gi/payment", {
                method: "POST",
                body: JSON.stringify({
                    giAccountId: selectedAccount.gi_id,
                    amount: Number(paymentForm.amount),
                    paymentDate: paymentForm.paymentDate,
                    paymentMethod: paymentForm.paymentMethod,
                    description: paymentForm.description
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Payment failed.");
            }

            const customerName = selectedAccount.customer_name;
            setShowPaymentModal(false);
            setSelectedAccount(null);

            // Refresh GI customer records
            await fetchCustomers();

            setPaymentReceipt({
                giNumber: data.payment?.giNumber || selectedAccount.gi_number,
                customerName,
                paymentMethod: paymentForm.paymentMethod,
                paymentDate: paymentForm.paymentDate,
                amountPaid: data.payment?.amount ?? Number(paymentForm.amount),
                remainingDue: data.payment?.totalRemaining,
                accountStatus: data.payment?.accountStatus,
            });
            toast.success("GI payment recorded successfully.");

        } catch (error) {
            console.error("Payment Error:", error);
            setPaymentError(error.message);

        } finally {
            setPaymentLoading(false);
        }
    };
    const handleGIPayment = async (e) => {
        e.preventDefault();
        if (paymentLoading) return;

        if (!selectedCustomer) {
            setPaymentError("Please select a GI customer.");
            return;
        }

        const amount = Number(paymentAmount);

        if (!amount || amount <= 0) {
            setPaymentError("Please enter a valid payment amount.");
            return;
        }

        const paymentData = {
            giAccountId: selectedCustomer.gi_id,
            amount,
            paymentType,
            paymentDate,
            paymentMethod,
            description: paymentDescription
        };

        try {
            setPaymentLoading(true);
            setPaymentError("");

            const response = await apiFetch("/gi/payment", {
                method: "POST",
                body: JSON.stringify(paymentData)
            });
            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Payment failed.");
            }

            const paidCustomerName = selectedCustomer.customer_name;
            const paidGINumber = data.payment?.giNumber || selectedCustomer.gi_number;
            const amountPaid = data.payment?.amount ?? amount;

            setShowPaymentModal(false);
            setSelectedCustomer(null);

            // Refresh GI customer records
            await fetchCustomers();

            setPaymentReceipt({
                giNumber: paidGINumber,
                customerName: paidCustomerName,
                paymentType,
                paymentMethod,
                paymentDate,
                amountPaid,
                principalPaid: data.payment?.principalPaid,
                interestPaid: data.payment?.interestPaid,
                remainingPrincipal: data.payment?.remainingPrincipal,
                remainingInterest: data.payment?.remainingInterest,
                remainingDue: data.payment?.totalRemaining,
                accountStatus: data.payment?.accountStatus,
            });
            toast.success(`Payment of ${currency(amountPaid)} recorded for ${paidGINumber}.`);

        } catch (error) {
            console.error("GI Payment Error:", error);
            setPaymentError(error.message || "Unable to record payment.");
        } finally {
            setPaymentLoading(false);
        }
    };
    return (
        <div className="gi-customer-page">


            <header className="gi-customer-header">
                <div>
                    <span className="gi-eyebrow">PRANALI JEWELLERS</span>
                    <h2><em>Girvi Customer Management</em></h2>
                </div>
            </header>

            {/* Summary Cards */}
            <div className="gi-customer-stats">

                <div className="gi-customer-stat-card">
                    <div>
                        <p>Total GI Accounts</p>
                        <h2>{customers.length}</h2>
                    </div>
                    <span className="gi-stat-icon">◇</span>
                </div>

                <div className="gi-customer-stat-card">
                    <div>
                        <p>Active Accounts</p>
                        <h2>{activeCount}</h2>
                    </div>
                    <span className="gi-stat-icon active-icon">✓</span>
                </div>

                <div className="gi-customer-stat-card">
                    <div>
                        <p>Completed Accounts</p>
                        <h2>{completedCount}</h2>
                    </div>
                    <span className="gi-stat-icon completed-icon">✓</span>
                </div>

                <div className="gi-customer-stat-card">
                    <div>
                        <p>Active Principal</p>
                        <h2>{currency(totalPrincipal)}</h2>
                    </div>
                    <span className="gi-stat-icon">₹</span>
                </div>

            </div>

            {/* Customer List */}
            <section className="gi-customer-panel">

                <div className="gi-customer-panel-header">
                    <div>
                        <h2>GI Account Records</h2>
                        <p>Search and manage your Girvi customers.</p>
                    </div>

                    <span className="gi-record-count">
                        {filteredCustomers.length} Records
                    </span>
                </div>

                {/* Search and Filters */}
                <div className="gi-customer-controls">

                    <div className="gi-search-box">
                        <span>⌕</span>

                        <input
                            type="text"
                            placeholder="Search GI number, customer or mobile..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <div className="gi-filter-buttons">
                        {["ALL", "ACTIVE", "COMPLETED"].map((filter) => (
                            <button
                                key={filter}
                                type="button"
                                className={
                                    activeFilter === filter ? "selected" : ""
                                }
                                onClick={() => setActiveFilter(filter)}
                            >
                                {filter === "ALL" ? "All Accounts" : filter}
                            </button>
                        ))}
                    </div>

                </div>

                {/* Table */}
                <div className="gi-customer-table-wrapper">

                    <table className="gi-customer-table">

                        <thead>
                            <tr>
                                <th>GI Number</th>
                                <th>Customer Name</th>
                                <th>Item Name</th>
                                <th>Mobile Number</th>
                                <th>Principal</th>
                                <th>Interest</th>
                                <th>Total Due</th>
                                <th>GI Date</th>
                                <th>Last Payment Amount</th>
                                <th>Last Payment Date</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>

                        <tbody>

                            {loading ? (
                                <tr>
                                    <td colSpan="10" className="gi-empty-state">
                                        Loading GI customers...
                                    </td>
                                </tr>

                            ) : error ? (
                                <tr>
                                    <td colSpan="7" className="gi-empty-state">
                                        {error}
                                        <br />
                                        <button
                                            type="button"
                                            onClick={fetchCustomers}
                                        >
                                            Retry
                                        </button>
                                    </td>
                                </tr>

                            ) : filteredCustomers.length > 0 ? (

                                filteredCustomers.map((customer) => (

                                    <tr key={customer.gi_id}>

                                        <td className="gi-number-cell">
                                            {customer.gi_number}
                                        </td>

                                        <td>{customer.customer_name}</td>

                                        <td>{customer.item_names || "-"}</td>

                                        <td>{customer.customer_phone}</td>

                                        <td>
                                            {currency(customer.principal)}
                                        </td>

                                        {/* Outstanding Interest */}
                                        <td>
                                            {currency(customer.interest_amount)}
                                        </td>

                                        {/* Total Amount Due */}
                                        <td>
                                            {currency(customer.total_due)}
                                        </td>

                                        <td>
                                            {customer.gi_date
                                                ? new Date(customer.gi_date).toLocaleDateString("en-IN")
                                                : "-"}
                                        </td>
                                        <td>
                                            {customer.last_payment_amount != null
                                                ? currency(customer.last_payment_amount)
                                                : "-"}
                                        </td>

                                        <td>
                                            {customer.last_payment_date
                                                ? new Date(customer.last_payment_date).toLocaleDateString("en-IN")
                                                : "-"}
                                        </td>
                                        <td>
                                            <span
                                                className={`gi-customer-status ${customer.account_status === "ACTIVE"
                                                    ? "status-active"
                                                    : "status-completed"
                                                    }`}
                                            >
                                                {customer.account_status}
                                            </span>
                                        </td>

                                        <td>
                                            <div className="gi-action-buttons">

                                                <button
                                                    type="button"
                                                    className="gi-view-button"
                                                    onClick={() => setViewCustomer(customer)}
                                                >
                                                    View
                                                </button>
                                                <button
                                                    type="button"
                                                    className="gi-payment-button"
                                                    onClick={() => openEditGI(customer)}
                                                >
                                                    Edit
                                                </button>

                                                {customer.account_status === "ACTIVE" && (
                                                    <button
                                                        type="button"
                                                        className="gi-payment-button"
                                                        onClick={() => openPaymentModal(customer)}
                                                    >
                                                        Payment
                                                    </button>
                                                )}

                                                <button
                                                    type="button"
                                                    className="gi-delete-button"
                                                    onClick={() => openDeleteGI(customer)}
                                                >
                                                    Delete
                                                </button>

                                            </div>
                                        </td>

                                    </tr>

                                ))
                            ) : (

                                <tr>
                                    <td colSpan="7" className="gi-empty-state">
                                        No GI customer records found.
                                    </td>
                                </tr>

                            )}

                        </tbody>

                    </table>

                </div>

            </section>
            {/* GI ACCOUNT VIEW DETAILS MODAL */}
            {viewCustomer && (
                <div
                    className="gi-modal-overlay gi-view-overlay"
                    onClick={() => setViewCustomer(null)}
                >
                    <section
                        className="gi-payment-modal gi-view-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="gi-view-title"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="gi-modal-header">
                            <div>
                                <h2 id="gi-view-title">GI Account Details</h2>
                                <p>{viewCustomer.gi_number || "GI Account"}</p>
                            </div>
                            <button
                                type="button"
                                className="gi-modal-close"
                                onClick={() => setViewCustomer(null)}
                                aria-label="Close account details"
                            >
                                &times;
                            </button>
                        </div>

                        <div className="gi-view-status-row">
                            <span className="gi-view-section-label">Account status</span>
                            <span className={`gi-customer-status ${viewCustomer.account_status === "ACTIVE"
                                ? "status-active"
                                : "status-completed"
                                }`}>
                                {viewCustomer.account_status || "UNKNOWN"}
                            </span>
                        </div>

                        <div className="gi-view-section">
                            <h3>Customer Information</h3>
                            <div className="gi-view-grid">
                                <div className="gi-view-field">
                                    <span>Customer Name</span>
                                    <strong>{viewCustomer.customer_name || "-"}</strong>
                                </div>
                                <div className="gi-view-field">
                                    <span>Mobile Number</span>
                                    <strong>{viewCustomer.customer_phone || "-"}</strong>
                                </div>
                                <div className="gi-view-field">
                                    <span>GI Number</span>
                                    <strong>{viewCustomer.gi_number || "-"}</strong>
                                </div>
                                <div className="gi-view-field">
                                    <span>GI Date</span>
                                    <strong>
                                        {viewCustomer.gi_date
                                            ? new Date(viewCustomer.gi_date).toLocaleDateString("en-IN")
                                            : "-"}
                                    </strong>
                                </div>
                            </div>
                        </div>

                        <div className="gi-view-section">
                            <h3>Pledged Jewellery</h3>
                            <div className="gi-view-grid">
                                <div className="gi-view-field gi-view-full-field">
                                    <span>Item Name(s)</span>
                                    <strong>{viewCustomer.item_names || "No item information available"}</strong>
                                </div>
                                <div className="gi-view-field">
                                    <span>Gross Weight</span>
                                    <strong>
                                        {viewCustomer.gross_weight != null
                                            ? `${viewCustomer.gross_weight} g`
                                            : viewCustomer.total_gross_weight != null
                                                ? `${viewCustomer.total_gross_weight} g`
                                                : "-"}
                                    </strong>
                                </div>
                            </div>
                            <p className="gi-view-note">
                                This list shows the item information returned by the GI Customers API.
                            </p>
                        </div>

                        <div className="gi-view-section">
                            <h3>Account Financial Summary</h3>
                            <div className="gi-view-grid">
                                <div className="gi-view-field">
                                    <span>Principal Amount</span>
                                    <strong>{currency(viewCustomer.principal)}</strong>
                                </div>
                                <div className="gi-view-field">
                                    <span>Outstanding Interest</span>
                                    <strong>{currency(viewCustomer.interest_amount)}</strong>
                                </div>
                                <div className="gi-view-field gi-view-highlight">
                                    <span>Total Amount Due</span>
                                    <strong>{currency(viewCustomer.total_due)}</strong>
                                </div>
                            </div>
                        </div>

                        <div className="gi-view-section">
                            <h3>Last Payment</h3>
                            <div className="gi-view-grid">
                                <div className="gi-view-field">
                                    <span>Last Payment Amount</span>
                                    <strong>
                                        {viewCustomer.last_payment_amount != null
                                            ? currency(viewCustomer.last_payment_amount)
                                            : "-"}
                                    </strong>
                                </div>
                                <div className="gi-view-field">
                                    <span>Last Payment Date</span>
                                    <strong>
                                        {viewCustomer.last_payment_date
                                            ? new Date(viewCustomer.last_payment_date).toLocaleDateString("en-IN")
                                            : "-"}
                                    </strong>
                                </div>
                            </div>
                        </div>

                        <div className="gi-view-actions">
                            <button
                                type="button"
                                className="gi-cancel-button"
                                onClick={() => setViewCustomer(null)}
                            >
                                Close
                            </button>
                        </div>
                    </section>
                </div>
            )}

            {/* DELETE GI ACCOUNT CAPTCHA MODAL */}
            {deleteGI && (
                <div
                    className="gi-modal-overlay"
                    onClick={() => {
                        if (!deleteLoading) {
                            setDeleteGI(null);
                            setDeleteCaptcha(null);
                        }
                    }}
                >
                    <div
                        className="gi-payment-modal gi-delete-modal"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="gi-modal-header">
                            <div>
                                <h2>Delete GI Account</h2>
                                <p>{deleteGI.gi_number}</p>
                            </div>
                            <button
                                type="button"
                                className="gi-modal-close"
                                disabled={deleteLoading}
                                onClick={() => {
                                    setDeleteGI(null);
                                    setDeleteCaptcha(null);
                                }}
                            >
                                &times;
                            </button>
                        </div>

                        <p className="gi-delete-warning">
                            This permanently deletes only this GI account, its jewellery items,
                            and its transaction history. The customer and their other GI accounts remain.
                        </p>

                        {captchaLoading ? (
                            <p>Loading numeric CAPTCHA...</p>
                        ) : deleteCaptcha ? (
                            <form onSubmit={handleDeleteGI}>
                                <label htmlFor="gi-delete-captcha">
                                    Solve: <strong>{deleteCaptcha.question}</strong>
                                </label>
                                <input
                                    id="gi-delete-captcha"
                                    type="number"
                                    inputMode="numeric"
                                    value={captchaAnswer}
                                    onChange={(e) => setCaptchaAnswer(e.target.value)}
                                    placeholder="Enter answer"
                                    required
                                    autoComplete="off"
                                />

                                {deleteError && (
                                    <p className="gi-payment-error">{deleteError}</p>
                                )}

                                <div className="gi-modal-actions">
                                    <button
                                        type="button"
                                        className="gi-cancel-button"
                                        disabled={deleteLoading}
                                        onClick={() => {
                                            setDeleteGI(null);
                                            setDeleteCaptcha(null);
                                        }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="gi-delete-button"
                                        disabled={deleteLoading}
                                    >
                                        {deleteLoading ? "Deleting..." : "Confirm Delete"}
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <>
                                {deleteError && (
                                    <p className="gi-payment-error">{deleteError}</p>
                                )}
                                <button
                                    type="button"
                                    onClick={() => openDeleteGI(deleteGI)}
                                >
                                    Retry CAPTCHA
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}

            {showPaymentModal && selectedAccount && (
                <div className="gi-modal-overlay">
                    <div className="gi-payment-modal">

                        <h2>Record GI Payment</h2>

                        <p>
                            GI Number: <strong>{selectedAccount.gi_number}</strong>
                        </p>

                        <p>
                            Customer: <strong>{selectedAccount.customer_name}</strong>
                        </p>

                        <form onSubmit={handlePaymentSubmit}>

                            <label>
                                Payment Amount (₹)

                                <input
                                    type="text"
                                    inputMode="decimal"
                                    value={paymentForm.amount}
                                    onChange={(e) =>
                                        setPaymentForm({
                                            ...paymentForm,
                                            amount: e.target.value
                                        })
                                    }
                                    placeholder="0.00"
                                />
                            </label>

                            <label>
                                Payment Date

                                <input
                                    type="date"
                                    value={paymentForm.paymentDate}
                                    onChange={(e) =>
                                        setPaymentForm({
                                            ...paymentForm,
                                            paymentDate: e.target.value
                                        })
                                    }
                                    required
                                />
                            </label>

                            <label>
                                Payment Method

                                <select
                                    value={paymentForm.paymentMethod}
                                    onChange={(e) =>
                                        setPaymentForm({
                                            ...paymentForm,
                                            paymentMethod: e.target.value
                                        })
                                    }
                                >
                                    <option value="CASH">Cash</option>
                                    <option value="UPI">UPI</option>
                                    <option value="BANK">Bank Transfer</option>
                                    <option value="CHEQUE">Cheque</option>
                                </select>
                            </label>

                            <label>
                                Description

                                <textarea
                                    value={paymentForm.description}
                                    onChange={(e) =>
                                        setPaymentForm({
                                            ...paymentForm,
                                            description: e.target.value
                                        })
                                    }
                                    placeholder="Enter payment description"
                                />
                            </label>

                            {paymentError && (
                                <p className="gi-payment-error">
                                    {paymentError}
                                </p>
                            )}

                            <div className="gi-modal-actions">

                                <button
                                    type="button"
                                    onClick={() => setShowPaymentModal(false)}
                                    disabled={paymentLoading}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={paymentLoading}
                                >
                                    {paymentLoading ? "Processing..." : "Submit Payment"}
                                </button>

                            </div>

                        </form>
                    </div>
                </div>
            )}
            {showPaymentModal && selectedCustomer && (
                <div
                    className="gi-modal-overlay"
                    onClick={() => {
                        if (!paymentLoading) {
                            setShowPaymentModal(false);
                            setPaymentError("");
                        }
                    }}
                >

                    <div
                        className="gi-payment-modal"
                        role="dialog"
                        aria-modal="true"
                        onClick={(e) => e.stopPropagation()}
                    >

                        <div className="gi-modal-header">
                            <div>
                                <h2>GI Payment</h2>
                                <p>{selectedCustomer.gi_number}</p>
                            </div>

                            <button
                                type="button"
                                className="gi-modal-close"
                                disabled={paymentLoading}
                                onClick={() => {
                                    setShowPaymentModal(false);
                                    setPaymentError("");
                                }}
                            >
                                &times;
                            </button>
                        </div>

                        <div className="gi-payment-customer">
                            <h3>{selectedCustomer.customer_name}</h3>
                            <p>{selectedCustomer.customer_phone}</p>
                        </div>

                        <div className="gi-payment-summary">

                            <div>
                                <span>Principal</span>
                                <strong>{currency(selectedCustomer.principal)}</strong>
                            </div>

                            <div>
                                <span>Outstanding Interest</span>
                                <strong>
                                    {currency(selectedCustomer.interest_amount)}
                                </strong>
                            </div>

                            <div className="gi-total-due">
                                <span>Total Amount Due</span>
                                <strong>
                                    {currency(selectedCustomer.total_due)}
                                </strong>
                            </div>

                        </div>

                        <form onSubmit={handleGIPayment}>

                            <div className="gi-form-group">
                                <label>Payment Type</label>

                                <select
                                    value={paymentType}
                                    onChange={(e) => {
                                        setPaymentType(e.target.value);
                                        setPaymentAmount("");
                                        setPaymentError("");
                                    }}
                                >
                                    <option value="INTEREST">
                                        Total Interest Payment
                                    </option>

                                    <option value="PRINCIPAL">
                                        Principal Payment
                                    </option>

                                    <option value="FULL_SETTLEMENT">
                                        Full Settlement (Interest + Principal)
                                    </option>
                                </select>
                            </div>

                            <div className="gi-form-group">
                                <label>Payment Amount (₹)</label>


                                <input
                                    type="number"
                                    inputMode="decimal"
                                    value={paymentAmount}
                                    onChange={(e) => {
                                        setPaymentAmount(e.target.value);
                                        setPaymentError("");
                                    }}

                                    placeholder="0.00"
                                />
                            </div>

                            <div className="gi-form-group">
                                <label>Payment Date</label>

                                <input
                                    type="date"
                                    value={paymentDate}
                                    onChange={(e) => setPaymentDate(e.target.value)}
                                    max={new Date().toISOString().split("T")[0]}
                                    required
                                />
                            </div>

                            <div className="gi-form-group">
                                <label>Payment Method</label>

                                <select
                                    value={paymentMethod}
                                    onChange={(e) => setPaymentMethod(e.target.value)}
                                >
                                    <option value="CASH">Cash</option>
                                    <option value="UPI">UPI</option>
                                    <option value="BANK">Bank Transfer</option>
                                    <option value="OTHER">Other</option>
                                </select>
                            </div>

                            <div className="gi-form-group">
                                <label>Description (Optional)</label>

                                <textarea
                                    value={paymentDescription}
                                    onChange={(e) =>
                                        setPaymentDescription(e.target.value)
                                    }
                                    placeholder="Enter payment details"
                                />
                            </div>

                            {paymentError && (
                                <p className="gi-payment-error" role="alert">
                                    {paymentError}
                                </p>
                            )}

                            <div className="gi-modal-actions">

                                <button
                                    type="button"
                                    className="gi-cancel-button"
                                    disabled={paymentLoading}
                                    onClick={() => {
                                        setShowPaymentModal(false);
                                        setPaymentError("");
                                    }}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="gi-submit-button"
                                    disabled={paymentLoading}
                                >
                                    {paymentLoading ? "Processing..." : "Submit Payment"}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>
            )}
            {/* ==========================================
    EDIT GI ACCOUNT MODAL
========================================== */}

            {editGI && (
                <div
                    className="gi-modal-overlay"
                    onClick={() => {
                        if (!editSaving) {
                            setEditGI(null);
                            setEditForm(null);
                            setEditError("");
                        }
                    }}
                >
                    <section
                        className="gi-payment-modal gi-edit-modal"
                        role="dialog"
                        aria-modal="true"
                        onClick={(e) => e.stopPropagation()}
                    >

                        {/* HEADER */}
                        <div className="gi-modal-header">
                            <div>
                                <h2>Edit GI Account</h2>
                                <p>{editGI.gi_number}</p>
                            </div>

                            <button
                                type="button"
                                className="gi-modal-close"
                                disabled={editSaving}
                                onClick={() => {
                                    setEditGI(null);
                                    setEditForm(null);
                                }}
                            >
                                &times;
                            </button>
                        </div>

                        {editLoading ? (
                            <div className="gi-empty-state">
                                Loading GI account details...
                            </div>
                        ) : editError && !editForm ? (
                            <div>
                                <p className="gi-payment-error">{editError}</p>

                                <button
                                    type="button"
                                    className="gi-cancel-button"
                                    onClick={() => {
                                        setEditGI(null);
                                        setEditError("");
                                    }}
                                >
                                    Close
                                </button>
                            </div>
                        ) : editForm && (

                            <form onSubmit={handleEditGISubmit}>

                                {/* CUSTOMER DETAILS */}
                                <div className="gi-view-section">
                                    <h3>1. Customer Information</h3>

                                    <div className="gi-form-group">
                                        <label>Customer Name</label>
                                        <input
                                            type="text"
                                            value={editForm.customer.name}
                                            onChange={(e) =>
                                                updateEditCustomer("name", e.target.value)
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="gi-form-group">
                                        <label>Mobile Number</label>
                                        <input
                                            type="tel"
                                            maxLength="10"
                                            value={editForm.customer.phone}
                                            onChange={(e) =>
                                                updateEditCustomer(
                                                    "phone",
                                                    e.target.value.replace(/\D/g, "")
                                                )
                                            }
                                            required
                                        />
                                    </div>

                                    <div className="gi-form-group">
                                        <label>Address</label>
                                        <textarea
                                            value={editForm.customer.address}
                                            onChange={(e) =>
                                                updateEditCustomer("address", e.target.value)
                                            }
                                        />
                                    </div>

                                    <div className="gi-form-group">
                                        <label>ID Reference</label>
                                        <input
                                            type="text"
                                            value={editForm.customer.idReference}
                                            onChange={(e) =>
                                                updateEditCustomer(
                                                    "idReference",
                                                    e.target.value
                                                )
                                            }
                                        />
                                    </div>
                                </div>

                                {/* JEWELLERY DETAILS */}
                                <div className="gi-view-section">
                                    <h3>2. Pledged Jewellery</h3>

                                    {editForm.items.map((item, index) => (
                                        <div
                                            className="gi-edit-item"
                                            key={item.id}
                                        >
                                            <h4>Item {index + 1}</h4>

                                            <div className="gi-form-group">
                                                <label>Metal Type</label>
                                                <select
                                                    value={item.itemType}
                                                    onChange={(e) =>
                                                        updateEditItem(
                                                            item.id,
                                                            "itemType",
                                                            e.target.value
                                                        )
                                                    }
                                                >
                                                    <option value="Gold">Gold</option>
                                                    <option value="Silver">Silver</option>
                                                    <option value="Other">Other</option>
                                                </select>
                                            </div>

                                            <div className="gi-form-group">
                                                <label>Item Name</label>
                                                <input
                                                    type="text"
                                                    value={item.itemName}
                                                    onChange={(e) =>
                                                        updateEditItem(
                                                            item.id,
                                                            "itemName",
                                                            e.target.value
                                                        )
                                                    }
                                                />
                                            </div>

                                            <div className="gi-form-group">
                                                <label>Purity</label>
                                                <input
                                                    type="text"
                                                    value={item.purity}
                                                    onChange={(e) =>
                                                        updateEditItem(
                                                            item.id,
                                                            "purity",
                                                            e.target.value
                                                        )
                                                    }
                                                    placeholder="22K / 24K / 18K"
                                                />
                                            </div>

                                            <div className="gi-form-group">
                                                <label>Gross Weight (g)</label>
                                                <input
                                                    type="number"
                                                    step="0.001"
                                                    min="0.001"
                                                    value={item.grossWeight}
                                                    onChange={(e) =>
                                                        updateEditItem(
                                                            item.id,
                                                            "grossWeight",
                                                            e.target.value
                                                        )
                                                    }
                                                    required
                                                />
                                            </div>

                                            <div className="gi-form-group">
                                                <label>Deduction Weight (g)</label>
                                                <input
                                                    type="number"
                                                    step="0.001"
                                                    min="0"
                                                    value={item.deductionWeight}
                                                    onChange={(e) =>
                                                        updateEditItem(
                                                            item.id,
                                                            "deductionWeight",
                                                            e.target.value
                                                        )
                                                    }
                                                />
                                            </div>

                                            <div className="gi-form-group">
                                                <label>Description</label>
                                                <textarea
                                                    value={item.description}
                                                    onChange={(e) =>
                                                        updateEditItem(
                                                            item.id,
                                                            "description",
                                                            e.target.value
                                                        )
                                                    }
                                                />
                                            </div>

                                            {editForm.items.length > 1 && (
                                                <button
                                                    type="button"
                                                    className="gi-delete-button"
                                                    onClick={() => removeEditItem(item.id)}
                                                >
                                                    Remove Item
                                                </button>
                                            )}
                                        </div>
                                    ))}

                                    <button
                                        type="button"
                                        className="gi-payment-button"
                                        onClick={addEditItem}
                                    >
                                        + Add Jewellery Item
                                    </button>
                                </div>

                                {/* FINANCIAL DETAILS */}
                                <div className="gi-view-section">
                                    <h3>3. Financial Information</h3>

                                    {editForm.accountStatus === "ACTIVE" ? (
                                        <>
                                            <div className="gi-form-group">
                                                <label>
                                                    Current Outstanding Principal (₹)
                                                </label>

                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="0.01"
                                                    value={editForm.principal}
                                                    onChange={(e) =>
                                                        setEditForm((old) => ({
                                                            ...old,
                                                            principal: e.target.value
                                                        }))
                                                    }
                                                    required
                                                />
                                            </div>

                                            <div className="gi-form-group">
                                                <label>Monthly Interest Rate (%)</label>

                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="0.01"
                                                    value={editForm.interestRate}
                                                    onChange={(e) =>
                                                        setEditForm((old) => ({
                                                            ...old,
                                                            interestRate: e.target.value
                                                        }))
                                                    }
                                                    required
                                                />
                                            </div>

                                            <div className="gi-form-group">
                                                <label>GI Date</label>

                                                <input
                                                    type="date"
                                                    value={editForm.girviDate}
                                                    onChange={(e) =>
                                                        setEditForm((old) => ({
                                                            ...old,
                                                            girviDate: e.target.value
                                                        }))
                                                    }
                                                    required
                                                />
                                            </div>

                                            <p className="gi-view-note">
                                                Principal changes are recorded as
                                                adjustments. Interest rate changes apply
                                                prospectively.
                                            </p>
                                        </>
                                    ) : (
                                        <p className="gi-view-note">
                                            This account is completed. Customer and
                                            jewellery details can be edited, but financial
                                            details cannot be changed.
                                        </p>
                                    )}
                                </div>

                                {/* REVIEW */}
                                <div className="gi-view-section">
                                    <h3>4. Review Account</h3>

                                    <div className="gi-view-grid">
                                        <div className="gi-view-field">
                                            <span>GI Number</span>
                                            <strong>{editGI.gi_number}</strong>
                                        </div>

                                        <div className="gi-view-field">
                                            <span>Account Status</span>
                                            <strong>{editForm.accountStatus}</strong>
                                        </div>

                                        <div className="gi-view-field">
                                            <span>Customer</span>
                                            <strong>{editForm.customer.name}</strong>
                                        </div>

                                        <div className="gi-view-field">
                                            <span>Jewellery Items</span>
                                            <strong>{editForm.items.length}</strong>
                                        </div>

                                        {editForm.accountStatus === "ACTIVE" && (
                                            <div className="gi-view-field">
                                                <span>Outstanding Principal</span>
                                                <strong>
                                                    {currency(editForm.principal)}
                                                </strong>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* ERROR */}
                                {editError && (
                                    <p className="gi-payment-error">
                                        {editError}
                                    </p>
                                )}

                                {/* ACTIONS */}
                                <div className="gi-modal-actions">
                                    <button
                                        type="button"
                                        className="gi-cancel-button"
                                        disabled={editSaving}
                                        onClick={() => {
                                            setEditGI(null);
                                            setEditForm(null);
                                            setEditError("");
                                        }}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        className="gi-submit-button"
                                        disabled={editSaving}
                                    >
                                        {editSaving ? "Saving..." : "Save Changes"}
                                    </button>
                                </div>

                            </form>
                        )}

                    </section>
                </div>
            )}

            {/* GI PAYMENT RECEIPT MODAL */}
            {paymentReceipt && (
                <div
                    className="gi-modal-overlay"
                    onClick={() => setPaymentReceipt(null)}
                >
                    <section
                        className="gi-payment-modal gi-view-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="gi-payment-receipt-title"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="gi-modal-header">
                            <div>
                                <h2 id="gi-payment-receipt-title">✓ Payment Recorded</h2>
                                <p>{paymentReceipt.giNumber}</p>
                            </div>
                            <button
                                type="button"
                                className="gi-modal-close"
                                onClick={() => setPaymentReceipt(null)}
                                aria-label="Close payment receipt"
                            >
                                &times;
                            </button>
                        </div>

                        <div className="gi-view-section">
                            <h3>Payment Receipt Summary</h3>
                            <div className="gi-view-grid">
                                <div className="gi-view-field">
                                    <span>Customer</span>
                                    <strong>{paymentReceipt.customerName || "-"}</strong>
                                </div>
                                <div className="gi-view-field">
                                    <span>Payment Date</span>
                                    <strong>
                                        {paymentReceipt.paymentDate
                                            ? new Date(paymentReceipt.paymentDate).toLocaleDateString("en-IN")
                                            : "-"}
                                    </strong>
                                </div>
                                {paymentReceipt.paymentType && (
                                    <div className="gi-view-field">
                                        <span>Payment Type</span>
                                        <strong>{paymentReceipt.paymentType.replace(/_/g, " ")}</strong>
                                    </div>
                                )}
                                <div className="gi-view-field">
                                    <span>Payment Method</span>
                                    <strong>{paymentReceipt.paymentMethod || "-"}</strong>
                                </div>
                                <div className="gi-view-field gi-view-highlight">
                                    <span>Amount Paid</span>
                                    <strong>{currency(paymentReceipt.amountPaid)}</strong>
                                </div>
                                {paymentReceipt.remainingDue != null && (
                                    <div className="gi-view-field">
                                        <span>Remaining Due</span>
                                        <strong>{currency(paymentReceipt.remainingDue)}</strong>
                                    </div>
                                )}
                                {paymentReceipt.accountStatus && (
                                    <div className="gi-view-field">
                                        <span>Account Status</span>
                                        <strong>{paymentReceipt.accountStatus}</strong>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="gi-modal-actions">
                            <button
                                type="button"
                                className="gi-submit-button"
                                onClick={() => setPaymentReceipt(null)}
                            >
                                Done
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </div>

    );


}

export default GICustomer;