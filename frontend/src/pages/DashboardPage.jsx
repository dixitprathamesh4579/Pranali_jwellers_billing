import { useEffect, useState } from "react";
import { apiFetch } from "../utils/api.js";
import "./Dashboard.css";
import pranaliLogo from "../assets/pranali-jewellers-logo.png?inline";

// ==========================================
// HELPERS
// ==========================================

const money = (value) =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(Number(value) || 0);


// ==========================================
// INITIAL DASHBOARD DATA
// ==========================================

const initialData = {
    sales: 0,
    customers: 0,
    active: 0,
    completed: 0,
    bills: [],
    latestGI: [],
};


// ==========================================
// DASHBOARD COMPONENT
// ==========================================

export default function DashboardPage({ onNavigate }) {

    const [data, setData] = useState(initialData);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");


    // ==========================================
    // FETCH DASHBOARD DATA
    // ==========================================

    useEffect(() => {

        let live = true;

        const fetchDashboardData = async () => {

            try {

                setLoading(true);
                setError("");

                const paths = [
                    "/sh-bills/",
                    "/sh-bills/customers",
                    "/gi/customers?filter=active",
                    "/gi/customers?filter=completed",
                ];

                const responses = await Promise.all(
                    paths.map((path) => apiFetch(path))
                );

                const results = await Promise.all(
                    responses.map(async (response) => {

                        if (!response.ok) {
                            throw new Error(
                                "Dashboard information is temporarily unavailable."
                            );
                        }

                        return response.json();
                    })
                );

                if (
                    results.some(
                        (result) => result.success === false
                    )
                ) {
                    throw new Error(
                        "Dashboard information is temporarily unavailable."
                    );
                }

                if (!live) return;


                // ----------------------------------
                // EXTRACT BILL DATA
                // ----------------------------------

                const bills = Array.isArray(results[0].data)
                    ? results[0].data
                    : Array.isArray(results[0].bills)
                        ? results[0].bills
                        : [];


                // ----------------------------------
                // EXTRACT CUSTOMER DATA
                // ----------------------------------

                const customers = Array.isArray(results[1].data)
                    ? results[1].data
                    : Array.isArray(results[1].customers)
                        ? results[1].customers
                        : [];


                // ----------------------------------
                // EXTRACT ACTIVE GI DATA
                // ----------------------------------

                const activeCustomers = Array.isArray(results[2].data)
                    ? results[2].data
                    : Array.isArray(results[2].customers)
                        ? results[2].customers
                        : [];


                // ----------------------------------
                // EXTRACT COMPLETED GI DATA
                // ----------------------------------

                const completedCustomers = Array.isArray(results[3].data)
                    ? results[3].data
                    : Array.isArray(results[3].customers)
                        ? results[3].customers
                        : [];


                // ----------------------------------
                // CALCULATE TOTAL SALES
                // ----------------------------------

                const totalSales = bills.reduce(
                    (total, bill) =>
                        total +
                        Number(
                            bill.grand_total ||
                            bill.total_amount ||
                            0
                        ),
                    0
                );


                // ----------------------------------
                // LATEST 5 GI ACCOUNTS
                // ----------------------------------

                const latestGI = [...activeCustomers]
                    .sort((a, b) => {

                        const dateA = new Date(
                            (a.gi_date || a.girvi_date || a.created_at || 0)
                                .toString()
                                .slice(0, 10) + "T00:00:00"
                        ).getTime();

                        const dateB = new Date(
                            (b.gi_date || b.girvi_date || b.created_at || 0)
                                .toString()
                                .slice(0, 10) + "T00:00:00"
                        ).getTime();

                        return dateB - dateA;

                    })
                    .slice(0, 5);

                // ----------------------------------
                // UPDATE DASHBOARD
                // ----------------------------------

                setData({

                    sales: totalSales,

                    customers: customers.length,

                    active: activeCustomers.length,

                    completed: completedCustomers.length,

                    bills: bills.slice(0, 5),

                    latestGI,

                });

            } catch (err) {

                if (live) {
                    setError(err.message);
                }

            } finally {

                if (live) {
                    setLoading(false);
                }

            }

        };


        fetchDashboardData();

        return () => {
            live = false;
        };

    }, []);


    // ==========================================
    // DASHBOARD METRIC CARDS
    // ==========================================

    const metricCards = [

        {
            label: "Sales recorded",
            value: money(data.sales),
            icon: "▤",
            color: "gold",
            note: "Across fetched bills",
        },

        {
            label: "SH customers",
            value: data.customers,
            icon: "♙",
            color: "mint",
            note: "Registered customers",
        },

        {
            label: "Active Girvi",
            value: data.active,
            icon: "◇",
            color: "peach",
            note: "Open accounts",
        },

        {
            label: "Completed GI",
            value: data.completed,
            icon: "✓",
            color: "lavender",
            note: "Closed accounts",
        },

    ];


    // ==========================================
    // RENDER
    // ==========================================

    return (

        <div className="dashboard-page">


            {/* ----------------------------------
                WELCOME HEADER
            ---------------------------------- */}

            <div className="welcome-row">

                <div>

                    <span className="gi-eyebrow">
                        PRANALI JEWELLERS
                    </span>

                    <h2>
                        <em>Pranali Jewellers Dashboard</em>
                    </h2>

                </div>

                <button
                    className="primary-action"
                    onClick={() => onNavigate("New SH Bill")}
                >
                    ＋ <span>Create bill</span>
                </button>

            </div>


            {/* ----------------------------------
                ERROR MESSAGE
            ---------------------------------- */}

            {error && (

                <div className="inline-alert">

                    {error}

                    <button
                        onClick={() => window.location.reload()}
                    >
                        Retry
                    </button>

                </div>

            )}


            {/* ----------------------------------
                DASHBOARD METRICS
            ---------------------------------- */}

            <section className="metric-grid">

                {metricCards.map((card) => (

                    <article
                        className="metric-card"
                        key={card.label}
                    >

                        <div
                            className={`metric-icon ${card.color}`}
                        >
                            {card.icon}
                        </div>

                        <div className="metric-copy">

                            <span>{card.label}</span>

                            <strong>
                                {loading ? "—" : card.value}
                            </strong>

                            <small>{card.note}</small>

                        </div>

                    </article>

                ))}

            </section>


            {/* ----------------------------------
                DASHBOARD LOWER SECTION
            ---------------------------------- */}

            <div className="dashboard-grid">


                {/* ----------------------------------
                    RECENT BILLS
                ---------------------------------- */}

                <section className="surface-card recent-card">

                    <div className="section-head">

                        <div>

                            <span className="eyebrow">
                                SALES MANAGEMENT
                            </span>

                            <h2>Recent bills</h2>

                        </div>

                        <button
                            className="text-action"
                            onClick={() => onNavigate("New SH Bill")}
                        >
                            Create new ↗
                        </button>

                    </div>


                    <div className="table-scroll">

                        <table>

                            <thead>

                                <tr>
                                    <th>Bill number</th>
                                    <th>Customer</th>
                                    <th>Amount</th>
                                    <th>Date</th>
                                </tr>

                            </thead>


                            <tbody>

                                {loading ? (

                                    <tr>
                                        <td colSpan="4">
                                            Loading bills…
                                        </td>
                                    </tr>

                                ) : data.bills.length > 0 ? (

                                    data.bills.map((bill, index) => (

                                        <tr
                                            key={
                                                bill.id ||
                                                bill.bill_number ||
                                                index
                                            }
                                        >

                                            <td className="strong-cell">

                                                {bill.bill_number ||
                                                    bill.invoice_no ||
                                                    `Bill ${index + 1}`}

                                            </td>

                                            <td>

                                                {bill.customer_name ||
                                                    bill.customerName ||
                                                    "—"}

                                            </td>

                                            <td>

                                                {money(
                                                    bill.grand_total ||
                                                    bill.total_amount
                                                )}

                                            </td>

                                            <td>

                                                {bill.bill_date
                                                    ? new Date(
                                                        bill.bill_date
                                                    ).toLocaleDateString("en-IN")
                                                    : "—"}

                                            </td>

                                        </tr>

                                    ))

                                ) : (

                                    <tr>
                                        <td colSpan="4">
                                            No recent bills available.
                                        </td>
                                    </tr>

                                )}

                            </tbody>

                        </table>

                    </div>

                </section>



                {/* ----------------------------------
                    LATEST 5 GI ACCOUNTS
                ---------------------------------- */}

                <section className="surface-card latest-gi-card">

                    <div className="section-head">

                        <div>

                            <span className="eyebrow">
                                RECENT ACTIVITY
                            </span>

                            <h2>Latest 5 Girvi Accounts</h2>

                        </div>

                        <button
                            className="text-action"
                            onClick={() => onNavigate("GI Customers")}
                        >
                            View all ↗
                        </button>

                    </div>


                    <div className="table-scroll">

                        <table>

                            <thead>

                                <tr>
                                    <th>GI Number</th>
                                    <th>Customer</th>
                                    <th>Mobile</th>
                                    <th>Principal</th>
                                    <th>Girvi Date</th>
                                </tr>

                            </thead>


                            <tbody>

                                {loading ? (

                                    <tr>
                                        <td colSpan="5">
                                            Loading GI accounts…
                                        </td>
                                    </tr>

                                ) : data.latestGI.length > 0 ? (

                                    data.latestGI.map((account, index) => (

                                        <tr
                                            key={
                                                account.id ||
                                                account.gi_number ||
                                                index
                                            }
                                        >

                                            <td className="strong-cell">

                                                {account.gi_number ||
                                                    account.giNumber ||
                                                    account.account_number ||
                                                    "—"}

                                            </td>

                                            <td>

                                                {account.customer_name ||
                                                    account.customerName ||
                                                    account.name ||
                                                    "—"}

                                            </td>

                                            <td>

                                                {account.phone ||
                                                    account.mobile ||
                                                    account.customer_phone ||
                                                    "—"}

                                            </td>

                                            <td>

                                                {money(
                                                    account.principal_amount ||
                                                    account.principal ||
                                                    account.loan_amount ||
                                                    0
                                                )}

                                            </td>

                                            <td>
                                                {(account.gi_date || account.girvi_date)
                                                    ? new Date(
                                                        (account.gi_date || account.girvi_date).toString().slice(0, 10) +
                                                        "T00:00:00"
                                                    ).toLocaleDateString("en-IN")
                                                    : "—"}
                                            </td>

                                        </tr>

                                    ))

                                ) : (

                                    <tr>
                                        <td colSpan="5">
                                            No active Girvi accounts available.
                                        </td>
                                    </tr>

                                )}

                            </tbody>

                        </table>

                    </div>

                </section>

                <section className="surface-card quick-card">

                    <div className="quick-actions-grid">

                        <img
                            src={pranaliLogo}
                            alt="Pranali Jewellers Logo"
                            style={{
                                width: "100%",
                                maxWidth: "100%",
                                height: "auto",
                                objectFit: "contain"
                            }}
                        />

                    </div>

                </section>


            </div>

        </div>

    );

}