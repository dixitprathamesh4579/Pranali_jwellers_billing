import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import "./SHCustomers.css";
import { apiFetch } from "../utils/api.js";
import { saveOrSharePdf } from "../utils/pdfExport.js";
import { useToast } from "../components/ui/toastContext.js";


const money = (value) =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(Number(value) || 0);

const formatDate = (date) => {
    if (!date) return "-";

    return new Date(date).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

export default function SHCustomers() {
    const toast = useToast();
    const [customers, setCustomers] = useState([]);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("all");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [customerBills, setCustomerBills] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [selectedPaymentBill, setSelectedPaymentBill] = useState(null);

    const [paymentForm, setPaymentForm] = useState({
        payment_amount: "",
        payment_date: new Date().toISOString().split("T")[0],
        payment_mode: "CASH",
        remarks: ""
    });

    const [paymentLoading, setPaymentLoading] = useState(false);
    const [paymentMessage, setPaymentMessage] = useState("");

    const [historyBillId, setHistoryBillId] = useState(null);
    const [paymentHistory, setPaymentHistory] = useState([]);
    const [paymentHistoryLoading, setPaymentHistoryLoading] = useState(false);

    const [detailBill, setDetailBill] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const [paymentSuccessBill, setPaymentSuccessBill] = useState(null);

    // ---------------- DELETE BILL CAPTCHA ----------------

    const [deleteBill, setDeleteBill] = useState(null);
    const [deleteCaptcha, setDeleteCaptcha] = useState(null);
    const [deleteCaptchaAnswer, setDeleteCaptchaAnswer] = useState("");
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [deleteMessage, setDeleteMessage] = useState("");

    // ---------------- WHATSAPP REMINDER STATES ----------------

    const [reminderCustomer, setReminderCustomer] = useState(null);
    const [reminderPhone, setReminderPhone] = useState("");
    const [reminderDueData, setReminderDueData] = useState(null);

    const [reminderLoading, setReminderLoading] = useState(false);
    const [reminderError, setReminderError] = useState("");

    const [reminderMobileConfirmed, setReminderMobileConfirmed] =
        useState(false);

    const [reminderSending, setReminderSending] = useState(false);


    // ---------------- FETCH CUSTOMERS ----------------

    const fetchCustomers = async () => {
        try {
            setLoading(true);
            setError("");

            const params = new URLSearchParams({
                search: search.trim(),
                filter,
            });

            const response = await apiFetch(
                `/sh-bills/customers?${params.toString()}`
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to fetch customers."
                );
            }

            setCustomers(result.customers || []);

        } catch (err) {
            console.error("Fetch Customers Error:", err);
            setError(err.message || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    };


    // Fetch when search or filter changes

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchCustomers();
        }, 300);

        return () => clearTimeout(timer);
    }, [search, filter]);


    // ---------------- CUSTOMER SUMMARY ----------------

    const totalCustomers = customers.length;

    const pendingCustomers = customers.filter(
        (customer) => Number(customer.total_due) > 0
    ).length;

    const totalPurchase = customers.reduce(
        (sum, customer) =>
            sum + Number(customer.total_purchase || 0),
        0
    );

    const totalDue = customers.reduce(
        (sum, customer) =>
            sum + Number(customer.total_due || 0),
        0
    );


    // ---------------- CUSTOMER BILL HISTORY ----------------

    const viewCustomer = async (customer) => {
        try {
            setSelectedCustomer(customer);
            setCustomerBills([]);
            setHistoryLoading(true);

            const response = await apiFetch(
                `/sh-bills/customers/${encodeURIComponent(
                    customer.customer_phone
                )}/bills`
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to fetch bill history."
                );
            }

            setCustomerBills(result.bills || []);

        } catch (err) {
            console.error("Customer History Error:", err);
            setError(err.message);
        } finally {
            setHistoryLoading(false);
        }
    };


    // ---------------- REFRESH CUSTOMER DETAILS ----------------

    const refreshCustomerDetails = async () => {
        if (!selectedCustomer) return;

        await fetchCustomers();

        const response = await apiFetch(
            `/sh-bills/customers/${encodeURIComponent(
                selectedCustomer.customer_phone
            )}/bills`
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to refresh bill history."
            );
        }

        const updatedBills = result.bills || [];

        setCustomerBills(updatedBills);

        // Recalculate customer totals from updated bills.

        const updatedCustomer = {
            ...selectedCustomer,

            total_purchase: updatedBills.reduce(
                (sum, bill) =>
                    sum + Number(bill.grand_total || 0),
                0
            ),

            total_paid: updatedBills.reduce(
                (sum, bill) =>
                    sum + Number(bill.paid_amount || 0),
                0
            ),

            total_due: updatedBills.reduce(
                (sum, bill) =>
                    sum + Number(bill.due_amount || 0),
                0
            )
        };

        setSelectedCustomer(updatedCustomer);
    };


    // ---------------- OPEN PAYMENT FORM ----------------

    const openPaymentForm = (bill) => {
        setSelectedPaymentBill(bill);

        setPaymentForm({
            payment_amount: "",
            payment_date: new Date().toISOString().split("T")[0],
            payment_mode: "CASH",
            remarks: ""
        });

        setPaymentMessage("");
    };


    // ---------------- RECORD PAYMENT ----------------

    const handleRecordPayment = async (e) => {
        e.preventDefault();

        if (!selectedPaymentBill) return;

        const amount = Number(paymentForm.payment_amount);
        const due = Number(selectedPaymentBill.due_amount);

        if (!Number.isFinite(amount) || amount <= 0) {
            setPaymentMessage("Enter a valid payment amount.");
            return;
        }

        if (amount > due + 0.001) {
            setPaymentMessage(
                `Payment cannot exceed pending due of ${money(due)}.`
            );
            return;
        }

        try {
            setPaymentLoading(true);
            setPaymentMessage("");

            const response = await apiFetch(
                `/sh-bills/${selectedPaymentBill.id}/payments`,
                {
                    method: "POST",
                    body: JSON.stringify(paymentForm)
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to record payment."
                );
            }

            setPaymentSuccessBill({
                ...selectedPaymentBill,

                paid_amount:
                    Number(selectedPaymentBill.paid_amount || 0) + amount,

                due_amount:
                    Math.max(0, due - amount)
            });

            setPaymentMessage("Payment recorded successfully!");

            setSelectedPaymentBill(null);

            await refreshCustomerDetails();

        } catch (err) {
            setPaymentMessage(
                err.message || "Payment failed."
            );
        } finally {
            setPaymentLoading(false);
        }
    };


    // ---------------- VIEW COMPLETE BILL DETAILS ----------------

    const viewBillDetails = async (bill) => {
        try {
            setDetailLoading(true);
            setDetailBill(null);

            const response = await apiFetch(
                `/sh-bills/${bill.id}`
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to fetch bill details."
                );
            }

            const parsed = (value, fallback = []) => {
                if (Array.isArray(value)) return value;

                if (typeof value === "string") {
                    try {
                        return JSON.parse(value);
                    } catch {
                        return fallback;
                    }
                }

                return fallback;
            };

            setDetailBill({
                ...result.bill,
                items: parsed(result.bill.items),
                exchange_items: parsed(result.bill.exchange_items)
            });

        } catch (err) {
            setError(
                err.message || "Unable to fetch bill details."
            );
        } finally {
            setDetailLoading(false);
        }
    };


    // ---------------- PRINT BILL AS PDF ----------------

    const printBill = async (bill) => {
        try {
            // Always load the latest bill and payment records before printing.

            const [billResponse, paymentsResponse] = await Promise.all([
                apiFetch(`/sh-bills/${bill.id}`),
                apiFetch(`/sh-bills/${bill.id}/payments`)
            ]);

            const billResult = await billResponse.json();
            const paymentsResult = await paymentsResponse.json();

            if (!billResponse.ok) {
                throw new Error(
                    billResult.message ||
                    "Unable to fetch bill for printing."
                );
            }

            if (!paymentsResponse.ok) {
                throw new Error(
                    paymentsResult.message ||
                    "Unable to fetch updated payment details."
                );
            }

            const b = billResult.bill || bill;

            const payments = Array.isArray(paymentsResult.payments)
                ? paymentsResult.payments
                : [];

            const parseItems = (value) => {
                if (Array.isArray(value)) return value;

                if (typeof value === "string") {
                    try {
                        const parsed = JSON.parse(value);

                        return Array.isArray(parsed) ? parsed : [];
                    } catch {
                        return [];
                    }
                }

                return [];
            };

            const items = parseItems(b.items);
            const exchanges = parseItems(b.exchange_items);

            const safe = (value) =>
                String(value ?? "-").replace(/[&<>"']/g, (ch) => ({
                    "&": "&amp;",
                    "<": "&lt;",
                    ">": "&gt;",
                    '"': "&quot;",
                    "'": "&#39;"
                }[ch]));

            const pick = (obj, keys, fallback = "-") => {
                for (const key of keys) {
                    if (
                        obj?.[key] !== undefined &&
                        obj?.[key] !== null &&
                        obj[key] !== ""
                    ) {
                        return obj[key];
                    }
                }

                return fallback;
            };

            const num = (value) => Number(value) || 0;

            const rupees = (value) =>
                `Rs. ${num(value).toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                })}`;

            const dateText = (value) =>
                value ? formatDate(value) : "-";


            // Payment endpoint is the source for individual transactions.

            const paidAmount =
                b.paid_amount ??
                payments.reduce(
                    (sum, p) =>
                        sum + num(p.payment_amount),
                    0
                );

            const dueAmount =
                b.due_amount ??
                Math.max(
                    0,
                    num(b.net_payable ?? b.grand_total) -
                    num(paidAmount)
                );

            const paymentStatus =
                num(dueAmount) <= 0
                    ? "FULLY PAID"
                    : num(paidAmount) > 0
                        ? "PARTIALLY PAID"
                        : "PAYMENT PENDING";


            // ---------------- AMOUNT IN WORDS ----------------

            const amountInWords = (amount) => {
                const ones = [
                    "",
                    "One",
                    "Two",
                    "Three",
                    "Four",
                    "Five",
                    "Six",
                    "Seven",
                    "Eight",
                    "Nine",
                    "Ten",
                    "Eleven",
                    "Twelve",
                    "Thirteen",
                    "Fourteen",
                    "Fifteen",
                    "Sixteen",
                    "Seventeen",
                    "Eighteen",
                    "Nineteen"
                ];

                const tens = [
                    "",
                    "",
                    "Twenty",
                    "Thirty",
                    "Forty",
                    "Fifty",
                    "Sixty",
                    "Seventy",
                    "Eighty",
                    "Ninety"
                ];

                const underThousand = (n) => {
                    let out = "";

                    if (n >= 100) {
                        out += `${ones[Math.floor(n / 100)]} Hundred `;
                        n %= 100;
                    }

                    if (n >= 20) {
                        out += `${tens[Math.floor(n / 10)]} `;
                        n %= 10;
                    }

                    if (n > 0) {
                        out += `${ones[n]} `;
                    }

                    return out.trim();
                };

                let n = Math.max(0, Math.round(num(amount)));

                if (!n) {
                    return "Zero Rupees Only";
                }

                const parts = [];

                const crore = Math.floor(n / 10000000);
                n %= 10000000;

                const lakh = Math.floor(n / 100000);
                n %= 100000;

                const thousand = Math.floor(n / 1000);
                n %= 1000;

                if (crore) {
                    parts.push(`${underThousand(crore)} Crore`);
                }

                if (lakh) {
                    parts.push(`${underThousand(lakh)} Lakh`);
                }

                if (thousand) {
                    parts.push(`${underThousand(thousand)} Thousand`);
                }

                if (n) {
                    parts.push(underThousand(n));
                }

                return `${parts.join(" ")} Rupees Only`;
            };


            // ---------------- ITEM ROWS ----------------

            const itemRows = (list, exchange = false) =>
                list.length
                    ? list.map((item, index) => {
                        const metal = pick(
                            item,
                            ["metal", "metal_type", "material"],
                            "-"
                        );

                        const purity = pick(
                            item,
                            ["purity", "metal_purity"],
                            ""
                        );

                        const metalPurity = purity
                            ? `${metal} / ${purity}`
                            : metal;

                        const weight = pick(
                            item,
                            ["weight", "net_weight", "gross_weight"],
                            "-"
                        );

                        const rate = pick(
                            item,
                            ["rate", "rate_per_gram", "price"],
                            0
                        );

                        const metalAmount = pick(
                            item,
                            [
                                "metalValue",
                                "metal_amount",
                                "gold_amount",
                                "metal_value"
                            ],
                            num(item.weight) * num(item.rate)
                        );

                        const making = pick(
                            item,
                            [
                                "makingCharges",
                                "making_charges",
                                "making_amount",
                                "making"
                            ],
                            0
                        );

                        const total = pick(
                            item,
                            [
                                "itemTotal",
                                "item_total",
                                "total",
                                "total_amount"
                            ],
                            num(metalAmount) + num(making)
                        );

                        return `
                            <tr>
                                <td class="center">${index + 1}</td>

                                <td>
                                    ${safe(
                            pick(
                                item,
                                [
                                    "name",
                                    "item_name",
                                    "description",
                                    "product"
                                ],
                                exchange
                                    ? "Exchange Jewellery"
                                    : "Jewellery Item"
                            )
                        )}
                                </td>

                                <td>${safe(metalPurity)}</td>

                                <td class="right">${safe(weight)}</td>

                                <td class="right">
                                    ${safe(num(rate).toFixed(2))}
                                </td>

                                <td class="right">
                                    ${safe(rupees(metalAmount))}
                                </td>

                                <td class="right">
                                    ${safe(rupees(making))}
                                </td>

                                <td class="right">
                                    ${safe(rupees(total))}
                                </td>
                            </tr>
                        `;
                    }).join("")
                    : `
                        <tr>
                            <td colspan="9" class="empty">
                                No ${exchange ? "exchange " : ""}jewellery items recorded.
                            </td>
                        </tr>
                    `;


            // ---------------- PAYMENT ROWS ----------------

            const paymentRows = payments.length
                ? payments.map((payment, index) => `
                    <tr>
                        <td class="center">${index + 1}</td>

                        <td>
                            ${safe(dateText(payment.payment_date))}
                        </td>

                        <td>
                            ${safe(
                    String(payment.payment_mode || "-")
                        .replaceAll("_", " ")
                )}
                        </td>

                        <td>
                            ${safe(payment.remarks || "-")}
                        </td>

                        <td class="right">
                            ${safe(rupees(payment.payment_amount))}
                        </td>
                    </tr>
                `).join("")
                : `
                    <tr>
                        <td colspan="5" class="empty">
                            No payment transactions recorded.
                        </td>
                    </tr>
                `;


            const subtotal = b.subtotal ?? b.grand_total ?? 0;
            const discount = b.discount_amount ?? b.discount ?? 0;
            const grandTotal = b.grand_total ?? b.net_payable ?? 0;

            // ---------------- EXCHANGE VALUE ----------------

            const calculatedExchangeValue = exchanges.reduce((sum, item) => {
                const weight = num(
                    pick(item, ["weight", "net_weight", "gross_weight"], 0)
                );

                const rate = num(
                    pick(item, ["rate", "rate_per_gram", "price"], 0)
                );

                const metalAmount = num(
                    pick(
                        item,
                        [
                            "metalValue",
                            "metal_amount",
                            "gold_amount",
                            "metal_value",
                            "amount",
                            "value"
                        ],
                        weight * rate
                    )
                );

                const making = num(
                    pick(
                        item,
                        [
                            "makingCharges",
                            "making_charges",
                            "making_amount",
                            "making"
                        ],
                        0
                    )
                );

                const total = num(
                    pick(
                        item,
                        [
                            "itemTotal",
                            "item_total",
                            "total",
                            "total_amount"
                        ],
                        metalAmount + making
                    )
                );

                return sum + total;
            }, 0);

            // Prefer saved exchange total when available.
            // Otherwise calculate it directly from exchange items.

            const exchangeValue =
                num(b.exchange_total) > 0
                    ? num(b.exchange_total)
                    : calculatedExchangeValue;

            // Amount remaining after deducting exchange jewellery.

            const netPayableAfterExchange = Math.max(
                0,
                num(grandTotal) - exchangeValue
            );

            const billDate = dateText(
                b.bill_date || b.created_at
            );


            // ---------------- BILL HTML ----------------

            const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Pranali Jewellers - ${safe(b.bill_number)}</title>

<style>
@page{size:A4 portrait;margin:9mm}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:#3f3325;font-family:Georgia,"Times New Roman",serif;font-size:10px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.invoice{min-height:277mm;border:2px solid #9b742e;padding:5px}
.inner{min-height:265mm;border:1px solid #c7a65d;padding:10px;display:flex;flex-direction:column}
.header{text-align:center;background:#f7f1e4;padding:8px 6px 10px;border-bottom:1px solid #d7c49b}
.brand{font-size:23px;font-weight:bold;letter-spacing:1px;color:#80551b;margin:0 0 3px}
.tagline{font-size:9px;letter-spacing:.5px;margin:0 0 4px}
.owner,.address,.contact{font-size:8px;margin:2px 0;color:#55452f}
.title{font-size:17px;font-weight:bold;color:#80551b;margin:8px 0 0}
.info{display:grid;grid-template-columns:1.2fr 1fr;gap:12px;margin:12px 0 8px}
.info-box{border:1px solid #d8c9a8;border-radius:5px;overflow:hidden;min-height:85px}
.box-title{background:#f2e8d0;color:#5d4829;font-weight:bold;padding:6px 9px;font-size:9px}
.info-body{padding:8px 10px;line-height:2;font-size:9px}
.info-body strong{font-weight:bold}
.section-title{font-size:11px;font-weight:bold;color:#80551b;margin:8px 0 5px}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th{background:#80551b;color:#fff;padding:6px 4px;border:1px solid #b69a68;font-size:8px}
td{padding:6px 4px;border:1px solid #cfc3aa;font-size:8px;overflow-wrap:anywhere}
.center{text-align:center}.right{text-align:right;white-space:nowrap}
.empty{text-align:center;color:#76664e;padding:10px}
.summary{margin:10px 0 0 auto;width:100%;max-width:100%}
.summary-row{display:flex;justify-content:space-between;padding:5px 8px;border-bottom:1px solid #e7dfd0;font-size:9px}
.summary-row strong{font-weight:normal}
.summary-row.total{background:#80551b;color:white;font-weight:bold;border-radius:3px}
.summary-row.total strong{font-weight:bold}
.words{border:1px solid #d8c9a8;background:#f8f3e8;border-radius:5px;padding:9px 10px;margin-top:14px;min-height:55px}
.words-title{font-size:9px;font-weight:bold;color:#80551b;margin-bottom:8px}
.words-text{font-size:9px}
.payments{margin-top:12px}
.status{font-size:8px;font-weight:bold;color:#80551b;text-align:right;margin-top:5px}
.bottom{margin-top:auto;padding-top:16px}
.terms{border-top:1px solid #b99b62;padding-top:8px;font-size:8px;line-height:1.5}
.terms-title{font-weight:bold;color:#80551b;margin-bottom:4px}
.signatures{display:grid;grid-template-columns:1fr 1fr;gap:35px;margin-top:22px;text-align:center;font-size:8px}
.sign-line{border-top:1px solid #777;padding-top:5px;margin-top:17px}
.sign-brand{font-weight:bold;margin-top:5px}
.footer{background:#80551b;color:#f8edcf;text-align:center;padding:5px;margin-top:12px;font-style:italic;font-size:9px}
@media print{.invoice{break-inside:avoid}tr{break-inside:avoid}}
</style>
</head>

<body>
<div class="invoice">
<div class="inner">

<header class="header">
<div class="brand">PRANALI JEWELLERS</div>
<p class="tagline">GOLD | SILVER | ONE GRAM | CUSTOM JEWELLERY</p>
<p class="owner">BY - Prakash Dixit(sir)</p>
<p class="address">Grampanchayat Gala No.04, Main Road - mandai, Dighanchi, Maharashtra - 415315</p>
<p class="contact">Phone: +91 9421124579 | Email: pranalijewellers@gmail.com</p>
<div class="title">SALES INVOICE</div>
</header>

<div class="info">

<section class="info-box">
<div class="box-title">CUSTOMER DETAILS</div>
<div class="info-body">
<div>Name: <strong>${safe(b.customer_name)}</strong></div>
<div>Mobile: <strong>${safe(b.customer_phone)}</strong></div>
<div>Address: <strong>${safe(b.customer_address || "-")}</strong></div>
</div>
</section>

<section class="info-box">
<div class="box-title">INVOICE DETAILS</div>
<div class="info-body">
<div>Bill No: <strong>${safe(b.bill_number)}</strong></div>
<div>Date: <strong>${safe(billDate)}</strong></div>
<div>Status: <strong>${safe(paymentStatus)}</strong></div>
</div>
</section>

</div>

<div class="section-title">NEW GOLD / SILVER / OTHER DETAILS</div>

<table>
<thead>
<tr>
<th style="width:4%">Sr.</th>
<th style="width:20%">Jewellery Description</th>
<th style="width:14%">Metal / Purity</th>
<th style="width:9%">Wt. (g)</th>
<th style="width:10%">Rate per g</th>
<th style="width:13%">Metal</th>
<th style="width:12%">Making</th>
<th style="width:18%">Total</th>
</tr>
</thead>
<tbody>${itemRows(items)}</tbody>
</table>

${exchanges.length ? `
<div class="section-title">EXCHANGE JEWELLERY DETAILS</div>

<table>
<thead>
<tr>
<th style="width:4%">Sr.</th>
<th style="width:20%">Jewellery Description</th>
<th style="width:14%">Metal / Purity</th>
<th style="width:9%">Wt. (g)</th>
<th style="width:10%">Rate per g</th>
<th style="width:13%">Metal</th>
<th style="width:12%">Making</th>
<th style="width:18%">Total</th>
</tr>
</thead>
<tbody>${itemRows(exchanges, true)}</tbody>
</table>
` : ""}

<div class="summary">

<div class="summary-row">
<span>Subtotal</span>
<strong>${safe(rupees(subtotal))}</strong>
</div>

<div class="summary-row">
<span>Discount</span>
<strong>${safe(rupees(discount))}</strong>
</div>

${num(b.gst_amount) ? `
<div class="summary-row">
<span>GST</span>
<strong>${safe(rupees(b.gst_amount))}</strong>
</div>
` : ""}

${exchangeValue > 0 ? `
<div class="summary-row exchange-row">
<span>EXCHANGE VALUE</span>
<strong>${safe(rupees(exchangeValue))}</strong>
</div>

<div class="summary-row net-payable-row">
<span>NET PAYABLE AFTER EXCHANGE</span>
<strong>${safe(rupees(netPayableAfterExchange))}</strong>
</div>
` : ""}

<div class="summary-row total">
<span>GRAND TOTAL</span>
<strong>${safe(rupees(grandTotal))}</strong>
</div>

<div class="summary-row">
<span>PAID AMOUNT</span>
<strong>${safe(rupees(paidAmount))}</strong>
</div>

<div class="summary-row">
<span>DUE AMOUNT</span>
<strong>${safe(rupees(dueAmount))}</strong>
</div>

</div>

<div class="words">
<div class="words-title">TOTAL AMOUNT IN WORDS</div>
<div class="words-text">
${safe(amountInWords(
                b.net_payable ??
                netPayableAfterExchange ??
                grandTotal
            ))}
</div>
</div>

${payments.length ? `
<section class="payments">

<div class="section-title">
PAYMENT DETAILS / UPDATED PAYMENT HISTORY
</div>

<table>
<thead>
<tr>
<th style="width:8%">Sr.</th>
<th style="width:19%">Payment Date</th>
<th style="width:20%">Payment Mode</th>
<th>Remarks</th>
<th style="width:22%">Amount</th>
</tr>
</thead>
<tbody>${paymentRows}</tbody>
</table>

<div class="status">
TOTAL PAYMENTS RECEIVED: ${safe(rupees(paidAmount))}
&nbsp; | &nbsp;
BALANCE DUE: ${safe(rupees(dueAmount))}
</div>

</section>
` : ""}

<div class="bottom">

<div class="terms">
<div class="terms-title">TERMS &amp; CONDITIONS</div>

<div>1. Goods once sold will not be taken back or exchanged.</div>
<div>2. Purity as per applicable hallmark details.</div>
<div>3. Thank you for shopping with us.</div>

<div class="signatures">

<div>
<div class="sign-line">Customer Signature</div>
</div>

<div>
<div class="sign-line">Authorised Signatory</div>
<div class="sign-brand">PRANALI JEWELLERS</div>
</div>

</div>
</div>

<div class="footer">
Your Trust &nbsp; • &nbsp; Our Heritage &nbsp; • &nbsp; Timeless Jewellery
</div>

</div>
</div>
</div>

<script>
window.addEventListener("load",()=>setTimeout(()=>window.print(),400));
window.addEventListener("afterprint",()=>window.close());
</script>

</body>
</html>`;


            const generateBillPdfBlob = () => {
                const doc = new jsPDF({
                    orientation: "portrait",
                    unit: "mm",
                    format: "a4",
                    compress: true,
                });

                const pageW = 210;
                const margin = 10;

                doc.setDrawColor(155, 116, 46);
                doc.setLineWidth(0.6);
                doc.rect(5, 5, pageW - 10, 287);
                doc.setDrawColor(199, 166, 93);
                doc.setLineWidth(0.2);
                doc.rect(7, 7, pageW - 14, 283);

                doc.setFillColor(247, 241, 228);
                doc.rect(8, 8, pageW - 16, 33, "F");

                doc.setTextColor(128, 85, 27);
                doc.setFont("helvetica", "bold");
                doc.setFontSize(17);
                doc.text("PRANALI JEWELLERS", pageW / 2, 15, { align: "center" });

                doc.setFont("helvetica", "normal");
                doc.setFontSize(8);
                doc.setTextColor(85, 69, 47);
                doc.text("GOLD | SILVER | ONE GRAM | CUSTOM JEWELLERY", pageW / 2, 20, { align: "center" });
                doc.text("Grampanchayat Gala No.04, Main Road - mandai, Dighanchi, Maharashtra - 415315", pageW / 2, 24.5, { align: "center" });
                doc.text("Phone: +91 9421124579 | Email: pranalijewellers@gmail.com", pageW / 2, 29, { align: "center" });

                doc.setTextColor(128, 85, 27);
                doc.setFont("helvetica", "bold");
                doc.setFontSize(12);
                doc.text("SALES INVOICE", pageW / 2, 36.5, { align: "center" });

                let y = 46;
                doc.setFontSize(8.5);
                doc.setTextColor(63, 51, 37);
                doc.setFont("helvetica", "bold");
                doc.text("CUSTOMER DETAILS", margin, y);
                doc.text("INVOICE DETAILS", 120, y);

                y += 5;
                doc.setFont("helvetica", "normal");
                doc.text(`Name: ${String(b.customer_name || "-")}`, margin, y);
                doc.text(`Bill No: ${String(b.bill_number || "-")}`, 120, y);
                y += 4.5;
                doc.text(`Mobile: ${String(b.customer_phone || "-")}`, margin, y);
                doc.text(`Date: ${billDate}`, 120, y);
                y += 4.5;
                doc.text(`Address: ${String(b.customer_address || "-")}`, margin, y, { maxWidth: 100 });
                doc.text(`Status: ${paymentStatus}`, 120, y);

                y += 8;

                const mapRows = (list, isExchange = false) =>
                    list.map((item, idx) => {
                        const metal = pick(item, ["metal", "metal_type", "material"], "-");
                        const purity = pick(item, ["purity", "metal_purity"], "");
                        const weight = pick(item, ["weight", "net_weight", "gross_weight"], "-");
                        const rate = pick(item, ["rate", "rate_per_gram", "price"], 0);
                        const metalAmount = pick(
                            item,
                            ["metalValue", "metal_amount", "gold_amount", "metal_value"],
                            num(item.weight) * num(item.rate)
                        );
                        const making = pick(
                            item,
                            ["makingCharges", "making_charges", "making_amount", "making"],
                            0
                        );
                        const total = pick(
                            item,
                            ["itemTotal", "item_total", "total", "total_amount"],
                            num(metalAmount) + num(making)
                        );
                        return [
                            String(idx + 1),
                            String(
                                pick(
                                    item,
                                    ["name", "item_name", "description", "product"],
                                    isExchange ? "Exchange Jewellery" : "Jewellery Item"
                                )
                            ),
                            purity ? `${metal} / ${purity}` : String(metal),
                            String(weight),
                            num(rate).toFixed(2),
                            rupees(metalAmount),
                            rupees(making),
                            rupees(total),
                        ];
                    });

                autoTable(doc, {
                    startY: y,
                    margin: { left: margin, right: margin },
                    head: [["Sr.", "Description", "Metal/Purity", "Wt(g)", "Rate/g", "Metal", "Making", "Total"]],
                    body: items.length
                        ? mapRows(items)
                        : [["-", "No jewellery items recorded.", "", "", "", "", "", ""]],
                    styles: { fontSize: 7.5, cellPadding: 2 },
                    headStyles: { fillColor: [128, 85, 27], textColor: 255 },
                });

                y = (doc.lastAutoTable?.finalY || y) + 6;

                if (exchanges.length) {
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(9);
                    doc.setTextColor(128, 85, 27);
                    doc.text("EXCHANGE JEWELLERY DETAILS", margin, y);
                    y += 2;

                    autoTable(doc, {
                        startY: y,
                        margin: { left: margin, right: margin },
                        head: [["Sr.", "Description", "Metal/Purity", "Wt(g)", "Rate/g", "Metal", "Making", "Total"]],
                        body: mapRows(exchanges, true),
                        styles: { fontSize: 7.5, cellPadding: 2 },
                        headStyles: { fillColor: [128, 85, 27], textColor: 255 },
                    });

                    y = (doc.lastAutoTable?.finalY || y) + 6;
                }

                const summaryRows = [
                    ["Subtotal", rupees(subtotal)],
                    ["Discount", rupees(discount)],
                ];
                if (num(b.gst_amount)) summaryRows.push(["GST", rupees(b.gst_amount)]);
                if (exchangeValue > 0) {
                    summaryRows.push(["Exchange Value", rupees(exchangeValue)]);
                    summaryRows.push(["Net Payable After Exchange", rupees(netPayableAfterExchange)]);
                }
                summaryRows.push(["Grand Total", rupees(grandTotal)]);
                summaryRows.push(["Paid Amount", rupees(paidAmount)]);
                summaryRows.push(["Due Amount", rupees(dueAmount)]);

                autoTable(doc, {
                    startY: y,
                    margin: { left: margin, right: margin },
                    body: summaryRows,
                    styles: { fontSize: 8.5, cellPadding: 2 },
                    columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right" } },
                });

                y = (doc.lastAutoTable?.finalY || y) + 6;

                doc.setFont("helvetica", "bold");
                doc.setFontSize(8.5);
                doc.setTextColor(128, 85, 27);
                doc.text("TOTAL AMOUNT IN WORDS:", margin, y);
                doc.setFont("helvetica", "normal");
                doc.setTextColor(63, 51, 37);
                doc.text(
                    amountInWords(b.net_payable ?? netPayableAfterExchange ?? grandTotal),
                    margin,
                    y + 4.5,
                    { maxWidth: pageW - margin * 2 }
                );
                y += 12;

                if (payments.length) {
                    autoTable(doc, {
                        startY: y,
                        margin: { left: margin, right: margin },
                        head: [["Sr.", "Payment Date", "Mode", "Remarks", "Amount"]],
                        body: payments.map((p, idx) => [
                            String(idx + 1),
                            dateText(p.payment_date),
                            String(p.payment_mode || "-").replaceAll("_", " "),
                            String(p.remarks || "-"),
                            rupees(p.payment_amount),
                        ]),
                        styles: { fontSize: 7.5, cellPadding: 2 },
                        headStyles: { fillColor: [128, 85, 27], textColor: 255 },
                    });
                }

                return doc.output("blob");
            };

            if (Capacitor.isNativePlatform()) {
                const pdfBlob = generateBillPdfBlob();
                await saveOrSharePdf({
                    blob: pdfBlob,
                    fileName: `Pranali-Jewellers-${b.bill_number || b.id}.pdf`,
                    title: `Pranali Jewellers Invoice ${b.bill_number || ""}`,
                    text: `Invoice ${b.bill_number || ""} - ${b.customer_name || ""}`,
                    dialogTitle: "Save, print, or share invoice PDF",
                });
                return;
            }

            const win = window.open("", "_blank");

            if (!win) {
                const pdfBlob = generateBillPdfBlob();
                await saveOrSharePdf({
                    blob: pdfBlob,
                    fileName: `Pranali-Jewellers-${b.bill_number || b.id}.pdf`,
                });
                return;
            }

            win.document.open();
            win.document.write(html);
            win.document.close();

        } catch (err) {
            console.error("Print Bill Error:", err);

            setError(
                err.message || "Printing failed."
            );
        }
    };


    // ---------------- VIEW PAYMENT HISTORY ----------------

    const viewPaymentHistory = async (bill) => {
        try {
            setHistoryBillId(bill.id);
            setPaymentHistory([]);
            setPaymentHistoryLoading(true);

            const response = await apiFetch(
                `/sh-bills/${bill.id}/payments`
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to fetch payment history."
                );
            }

            setPaymentHistory(result.payments || []);

        } catch (err) {
            setPaymentMessage(err.message);
        } finally {
            setPaymentHistoryLoading(false);
        }
    };


    // ---------------- OPEN DELETE BILL MODAL ----------------

    const openDeleteModal = async (bill) => {
        try {
            setDeleteBill(bill);
            setDeleteCaptcha(null);
            setDeleteCaptchaAnswer("");
            setDeleteMessage("");

            const response = await apiFetch(
                "/sh-bills/delete-captcha"
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to generate CAPTCHA."
                );
            }

            setDeleteCaptcha(result);

        } catch (err) {
            console.error("Delete CAPTCHA Error:", err);
            setDeleteMessage(err.message);
        }
    };


    // ---------------- DELETE SH BILL ----------------

    const handleDeleteBill = async (e) => {
        e.preventDefault();

        if (!deleteBill || !deleteCaptcha) return;

        if (!deleteCaptchaAnswer.trim()) {
            setDeleteMessage("Please enter CAPTCHA answer.");
            return;
        }

        try {
            setDeleteLoading(true);
            setDeleteMessage("");

            const response = await apiFetch(
                `/sh-bills/${deleteBill.id}`,
                {
                    method: "DELETE",
                    body: JSON.stringify({
                        captchaToken: deleteCaptcha.token,
                        captchaAnswer: deleteCaptchaAnswer.trim()
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to delete bill."
                );
            }

            // Close delete modal.

            setDeleteBill(null);
            setDeleteCaptcha(null);
            setDeleteCaptchaAnswer("");

            // Refresh customer and bill information.

            await refreshCustomerDetails();

            toast.success(
                result.message ||
                "Selected SH Bill and its payment history deleted successfully."
            );

        } catch (err) {
            console.error("Delete SH Bill Error:", err);

            setDeleteMessage(
                err.message || "Bill deletion failed."
            );

        } finally {
            setDeleteLoading(false);
        }
    };


    // ---------------- CLOSE CUSTOMER DETAILS ----------------

    const closeCustomer = () => {
        setSelectedCustomer(null);
        setCustomerBills([]);
    };


    // ========================================================
    // WHATSAPP CLOUD API PAYMENT REMINDER
    // ========================================================


    // ---------------- CLOSE REMINDER MODAL ----------------

    const closeReminderModal = () => {
        if (reminderSending) return;

        setReminderCustomer(null);
        setReminderPhone("");
        setReminderDueData(null);
        setReminderError("");
        setReminderMobileConfirmed(false);
        setReminderLoading(false);
    };


    // ---------------- FETCH CUSTOMER DUE DETAILS ----------------

    const startWhatsAppReminder = async (customer) => {
        try {
            setReminderLoading(true);
            setReminderError("");

            setReminderCustomer(customer);
            setReminderPhone(customer.customer_phone || "");
            setReminderDueData(null);
            setReminderMobileConfirmed(false);

            // Fetch latest customer bills and payment information.

            const response = await apiFetch(
                `/sh-bills/customers/${encodeURIComponent(
                    customer.customer_phone
                )}/bills`
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message ||
                    "Unable to fetch customer bills for reminder."
                );
            }

            const bills = result.bills || [];

            const totalPurchase = bills.reduce(
                (sum, bill) =>
                    sum + Number(bill.grand_total || 0),
                0
            );

            const totalPaid = bills.reduce(
                (sum, bill) =>
                    sum + Number(bill.paid_amount || 0),
                0
            );

            const totalDue = bills.reduce(
                (sum, bill) =>
                    sum + Number(bill.due_amount || 0),
                0
            );

            if (totalDue <= 0) {
                throw new Error(
                    "No pending dues found for this customer."
                );
            }

            const pendingBills = bills.filter(
                bill => Number(bill.due_amount) > 0
            );

            setReminderDueData({
                totalPurchase,
                totalPaid,
                totalDue,
                pendingBills
            });

        } catch (err) {
            console.error("WhatsApp Reminder Preparation Error:", err);

            setReminderError(
                err.message || "Unable to prepare WhatsApp reminder."
            );

        } finally {
            setReminderLoading(false);
        }
    };


    // ---------------- CONFIRM MOBILE NUMBER ----------------

    const confirmReminderMobile = () => {
        setReminderError("");

        const digits = reminderPhone.replace(/\D/g, "");

        // Accept either a 10-digit Indian mobile number
        // or a 12-digit number starting with 91.

        const mobile =
            digits.length === 12 && digits.startsWith("91")
                ? digits.slice(2)
                : digits;

        if (!/^[6-9]\d{9}$/.test(mobile)) {
            setReminderError(
                "Please enter a valid 10-digit Indian mobile number."
            );

            return;
        }

        if (!reminderDueData || reminderDueData.totalDue <= 0) {
            setReminderError(
                "No pending dues found for this customer."
            );

            return;
        }

        setReminderPhone(mobile);
        setReminderMobileConfirmed(true);
    };


    // ---------------- SEND WHATSAPP REMINDER ----------------

    const sendWhatsAppDueReminder = async () => {
        if (!reminderCustomer || !reminderMobileConfirmed) {
            return;
        }

        if (reminderSending) {
            return;
        }

        try {
            setReminderSending(true);
            setReminderError("");

            const response = await apiFetch(
                "/whatsapp/send-due-reminder",
                {
                    method: "POST",

                    body: JSON.stringify({
                        // Original customer number is used by backend
                        // to identify the customer and fetch bills.

                        customerPhone:
                            reminderCustomer.customer_phone,

                        // Confirmed recipient number can be different
                        // from the saved customer number.

                        recipientPhone: reminderPhone
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message ||
                    "Unable to send WhatsApp reminder."
                );
            }

            const recipientLabel =
                reminderCustomer.customer_name || reminderPhone;

            setReminderCustomer(null);
            setReminderPhone("");
            setReminderDueData(null);
            setReminderError("");
            setReminderMobileConfirmed(false);

            toast.success(
                `WhatsApp payment reminder sent to ${recipientLabel}.`
            );

        } catch (err) {
            console.error(
                "WhatsApp Reminder Error:",
                err
            );

            setReminderError(
                err.message ||
                "Unable to send WhatsApp reminder."
            );

        } finally {
            setReminderSending(false);
        }
    };


    // ---------------- MARATHI MESSAGE PREVIEW ----------------

    const getMarathiReminderMessage = () => {
        if (!reminderCustomer || !reminderDueData) {
            return "";
        }

        const pendingBills = reminderDueData.pendingBills;

        const pendingBillNumbers = pendingBills
            .map(bill => bill.bill_number)
            .join(", ");

        const pendingBillDates = pendingBills
            .map(bill => {
                if (!bill.bill_date) return "-";

                const date = String(bill.bill_date).slice(0, 10);
                const parts = date.split("-");

                return parts.length === 3
                    ? `${parts[2]}/${parts[1]}/${parts[0]}`
                    : date;
            })
            .join(", ");

        const pendingItemNames = pendingBills
            .flatMap(bill => {
                try {
                    const items = typeof bill.items === "string"
                        ? JSON.parse(bill.items)
                        : bill.items;

                    return Array.isArray(items)
                        ? items.map(item => item.name).filter(Boolean)
                        : [];

                } catch {
                    return [];
                }
            })
            .join(", ");

        return `🙏 ॥ श्री गणेशाय नमः ॥

🌸 *प्रणाली ज्वेलर्स, दिघंची* 🌸

नमस्कार ${reminderCustomer.customer_name || "ग्राहक"} जी,

आपण आमच्या दुकानातून केलेल्या खरेदीबद्दल मनःपूर्वक धन्यवाद! 🙏

आपल्या बिलांची काही रक्कम अद्याप बाकी आहे. त्याची माहिती खालीलप्रमाणे:

🧾 *बिलाचा तपशील*

▪️ बिल क्रमांक: ${pendingBillNumbers || "-"}
▪️ बिल तारीख: ${pendingBillDates || "-"}
▪️ वस्तूचे नाव: ${pendingItemNames || "-"}
▪️ एकूण बिल रक्कम: ${money(reminderDueData.totalPurchase)}
▪️ जमा रक्कम: ${money(reminderDueData.totalPaid)}
▪️ *बाकी रक्कम: ${money(reminderDueData.totalDue)}

आपणास नम्र विनंती आहे की, कृपया आपल्या सोयीनुसार बाकी रक्कम जमा करावी.

💳 पैसे भरण्यासाठी सोबत दिलेला UPI QR कोड स्कॅन करा.

आपल्या सहकार्याची अपेक्षा आहे.

धन्यवाद! 🙏

*आपले विश्वासू,*
💎 *प्रणाली ज्वेलर्स*
📍 दिघंची, महाराष्ट्र
📞 9421124579`;
    };


    // ========================================================
    // UI
    // ========================================================

    return (
        <main className="shcustomers-page">

            {/* PAGE HEADER */}

            <div className="shcustomers-header">
                <div>
                    <span className="gi-eyebrow">PRANALI JEWELLERS</span>
                    <h2><em>Shop Customers</em></h2>
                </div>

                <button
                    className="shcustomers-refresh"
                    onClick={fetchCustomers}
                    type="button"
                >
                    ↻ Refresh
                </button>
            </div>


            {/* SUMMARY CARDS */}

            <section className="shcustomers-stats">

                <div className="shcustomer-stat-card">
                    <div className="shcustomer-stat-icon">♙</div>

                    <div>
                        <p>Total Customers</p>
                        <h2>{totalCustomers}</h2>
                    </div>
                </div>

                <div className="shcustomer-stat-card">
                    <div className="shcustomer-stat-icon">₹</div>

                    <div>
                        <p>Total Purchase</p>
                        <h2>{money(totalPurchase)}</h2>
                    </div>
                </div>

                <div className="shcustomer-stat-card">
                    <div className="shcustomer-stat-icon">!</div>

                    <div>
                        <p>Customers With Dues</p>
                        <h2>{pendingCustomers}</h2>
                    </div>
                </div>

                <div className="shcustomer-stat-card">
                    <div className="shcustomer-stat-icon">◷</div>

                    <div>
                        <p>Total Pending Amount</p>
                        <h2>{money(totalDue)}</h2>
                    </div>
                </div>

            </section>


            {/* CUSTOMER LIST */}

            <section className="shcustomers-card">

                <div className="shcustomers-list-heading">
                    <div>
                        <h2>Customer Directory</h2>

                        <p>
                            All customers created through SH Bills.
                        </p>
                    </div>
                </div>


                {/* SEARCH */}

                <div className="shcustomers-controls">

                    <div className="shcustomers-search">
                        <span>⌕</span>

                        <input
                            type="text"
                            placeholder="Search by bill number, name or mobile..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />

                        {search && (
                            <button
                                type="button"
                                onClick={() => setSearch("")}
                            >
                                ×
                            </button>
                        )}
                    </div>


                    <div className="shcustomers-filters">

                        <button
                            type="button"
                            className={filter === "all" ? "active" : ""}
                            onClick={() => setFilter("all")}
                        >
                            All Customers
                        </button>

                        <button
                            type="button"
                            className={filter === "pending" ? "active" : ""}
                            onClick={() => setFilter("pending")}
                        >
                            Pending Dues
                        </button>

                        <button
                            type="button"
                            className={filter === "paid" ? "active" : ""}
                            onClick={() => setFilter("paid")}
                        >
                            Fully Paid
                        </button>

                    </div>

                </div>


                {/* ERROR */}

                {error && (
                    <div className="shcustomers-error">
                        {error}
                    </div>
                )}


                {/* TABLE */}

                <div className="shcustomers-table-wrapper">

                    <table className="shcustomers-table">

                        <thead>
                            <tr>
                                <th>Customer</th>
                                <th>Mobile Number</th>
                                <th>Total Bills</th>
                                <th>Total Purchase</th>
                                <th>Total Exchange</th>
                                <th>Paid Amount</th>
                                <th>Pending Due</th>
                                <th>Last Bill</th>
                                <th>Action</th>
                            </tr>
                        </thead>

                        <tbody>

                            {loading ? (
                                <tr>
                                    <td
                                        colSpan="9"
                                        className="shcustomers-empty"
                                    >
                                        Loading customers...
                                    </td>
                                </tr>
                            ) : customers.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan="9"
                                        className="shcustomers-empty"
                                    >
                                        No customers found.
                                    </td>
                                </tr>
                            ) : (
                                customers.map((customer, index) => (

                                    <tr
                                        key={
                                            customer.customer_phone || index
                                        }
                                    >

                                        <td>
                                            <div className="shcustomer-name">

                                                <div className="shcustomer-avatar">
                                                    {customer.customer_name
                                                        ?.charAt(0)
                                                        .toUpperCase()}
                                                </div>

                                                <strong>
                                                    {customer.customer_name}
                                                </strong>

                                            </div>
                                        </td>

                                        <td>
                                            {customer.customer_phone}
                                        </td>

                                        <td>
                                            {customer.total_bills}
                                        </td>

                                        <td>
                                            {money(customer.total_purchase)}
                                        </td>

                                        <td>
                                            <span className="shcustomer-exchange">
                                                {money(customer.total_exchange)}
                                            </span>
                                        </td>

                                        <td>
                                            {money(customer.total_paid)}
                                        </td>

                                        <td>
                                            <span
                                                className={
                                                    Number(customer.total_due) > 0
                                                        ? "shcustomer-due"
                                                        : "shcustomer-paid"
                                                }
                                            >
                                                {money(customer.total_due)}
                                            </span>
                                        </td>

                                        <td>
                                            {formatDate(
                                                customer.last_bill_date
                                            )}
                                        </td>

                                        <td>
                                            <div className="shcustomer-list-actions">

                                                <button
                                                    className="shcustomer-view-button"
                                                    type="button"
                                                    onClick={() =>
                                                        viewCustomer(customer)
                                                    }
                                                >
                                                    View Details
                                                </button>

                                                {Number(customer.total_due) > 0 && (
                                                    <button
                                                        className="shcustomer-whatsapp-button"
                                                        type="button"
                                                        disabled={
                                                            reminderLoading ||
                                                            reminderSending
                                                        }
                                                        onClick={() =>
                                                            startWhatsAppReminder(customer)
                                                        }
                                                    >
                                                        {reminderLoading
                                                            ? "Loading..."
                                                            : "WhatsApp Reminder"}
                                                    </button>
                                                )}

                                            </div>
                                        </td>

                                    </tr>

                                ))
                            )}

                        </tbody>

                    </table>

                </div>


                <div className="shcustomers-table-footer">
                    Showing {customers.length} customers
                </div>

            </section>


            {/* ================================================= */}
            {/* CUSTOMER DETAILS MODAL */}
            {/* ================================================= */}

            {selectedCustomer && (

                <div
                    className="shcustomer-modal-overlay"
                    onClick={closeCustomer}
                >

                    <section
                        className="shcustomer-modal"
                        onClick={(e) => e.stopPropagation()}
                    >

                        <div className="shcustomer-modal-header">

                            <div>
                                <h2>Customer Details</h2>

                                <p>
                                    Customer billing information and history.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeCustomer}
                            >
                                ×
                            </button>

                        </div>


                        <div className="shcustomer-profile">

                            <div className="shcustomer-profile-avatar">
                                {selectedCustomer.customer_name
                                    ?.charAt(0)
                                    .toUpperCase()}
                            </div>

                            <div>
                                <h3>
                                    {selectedCustomer.customer_name}
                                </h3>

                                <p>
                                    {selectedCustomer.customer_phone}
                                </p>

                                <p>
                                    {selectedCustomer.customer_address ||
                                        "No address available"}
                                </p>
                            </div>

                        </div>


                        <div className="shcustomer-history-stats">

                            <div>
                                <span>Total Purchase</span>

                                <strong>
                                    {money(selectedCustomer.total_purchase)}
                                </strong>
                            </div>

                            <div>
                                <span>Total Paid</span>

                                <strong>
                                    {money(selectedCustomer.total_paid)}
                                </strong>
                            </div>

                            <div>
                                <span>Pending Due</span>

                                <strong className="shcustomer-due">
                                    {money(selectedCustomer.total_due)}
                                </strong>
                            </div>

                        </div>


                        <h3 className="shcustomer-history-title">
                            Bill History
                        </h3>


                        {historyLoading ? (
                            <p className="shcustomers-empty">
                                Loading bill history...
                            </p>
                        ) : customerBills.length === 0 ? (
                            <p className="shcustomers-empty">
                                No bill history found.
                            </p>
                        ) : (

                            <div className="shcustomer-history-table-wrapper">

                                <table className="shcustomers-table">

                                    <thead>
                                        <tr>
                                            <th>Bill Number</th>
                                            <th>Date</th>
                                            <th>Billing Type</th>
                                            <th>Grand Total</th>
                                            <th>Paid</th>
                                            <th>Due</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>

                                    <tbody>

                                        {customerBills.map((bill) => (

                                            <tr key={bill.id}>

                                                <td>
                                                    {bill.bill_number}
                                                </td>

                                                <td>
                                                    {formatDate(bill.bill_date)}
                                                </td>

                                                <td>
                                                    {bill.billing_type}
                                                </td>

                                                <td>
                                                    {money(bill.grand_total)}
                                                </td>

                                                <td className="shcustomer-paid">
                                                    {money(bill.paid_amount)}
                                                </td>

                                                <td>
                                                    <span
                                                        className={
                                                            Number(bill.due_amount) > 0
                                                                ? "shcustomer-due"
                                                                : "shcustomer-paid"
                                                        }
                                                    >
                                                        {money(bill.due_amount)}
                                                    </span>
                                                </td>

                                                <td>
                                                    <div className="shcustomer-actions">

                                                        <button
                                                            type="button"
                                                            className="shcustomer-history-button"
                                                            onClick={() =>
                                                                viewBillDetails(bill)
                                                            }
                                                        >
                                                            View Bill
                                                        </button>

                                                        <button
                                                            type="button"
                                                            className="shcustomer-history-button"
                                                            onClick={() =>
                                                                printBill(bill)
                                                            }
                                                        >
                                                            Print / PDF
                                                        </button>

                                                        {Number(bill.due_amount) > 0 && (
                                                            <button
                                                                type="button"
                                                                className="shcustomer-payment-button"
                                                                onClick={() =>
                                                                    openPaymentForm(bill)
                                                                }
                                                            >
                                                                + Payment
                                                            </button>
                                                        )}

                                                        <button
                                                            type="button"
                                                            className="shcustomer-history-button"
                                                            onClick={() =>
                                                                viewPaymentHistory(bill)
                                                            }
                                                        >
                                                            History
                                                        </button>

                                                        <button
                                                            type="button"
                                                            className="shcustomer-delete-button"
                                                            onClick={() =>
                                                                openDeleteModal(bill)
                                                            }
                                                        >
                                                            Delete
                                                        </button>

                                                    </div>
                                                </td>

                                            </tr>

                                        ))}

                                    </tbody>

                                </table>

                            </div>
                        )}


                        {/* COMPLETE BILL DETAILS MODAL */}

                        {detailLoading && (
                            <div className="shcustomer-modal-overlay">
                                <section className="shcustomer-payment-modal">
                                    <p>Loading bill details...</p>
                                </section>
                            </div>
                        )}


                        {detailBill && (

                            <div
                                className="shcustomer-modal-overlay"
                                onClick={() => setDetailBill(null)}
                            >

                                <section
                                    className="shcustomer-payment-modal shcustomer-bill-detail-modal"
                                    onClick={(e) => e.stopPropagation()}
                                >

                                    <div className="shcustomer-modal-header">

                                        <div>
                                            <h2>
                                                Bill Details · {detailBill.bill_number}
                                            </h2>

                                            <p>
                                                Complete saved bill information
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setDetailBill(null)}
                                        >
                                            ×
                                        </button>

                                    </div>


                                    <div className="shcustomer-bill-detail-content">

                                        <h3>Customer & Bill</h3>

                                        <div className="shcustomer-bill-detail-grid">

                                            <div>
                                                <span>Customer</span>
                                                <strong>
                                                    {detailBill.customer_name}
                                                </strong>
                                            </div>

                                            <div>
                                                <span>Mobile</span>
                                                <strong>
                                                    {detailBill.customer_phone}
                                                </strong>
                                            </div>

                                            <div>
                                                <span>Date</span>
                                                <strong>
                                                    {formatDate(detailBill.bill_date)}
                                                </strong>
                                            </div>

                                            <div>
                                                <span>Billing Type</span>
                                                <strong>
                                                    {detailBill.billing_type}
                                                </strong>
                                            </div>

                                            <div className="wide">
                                                <span>Address</span>
                                                <strong>
                                                    {detailBill.customer_address || "-"}
                                                </strong>
                                            </div>

                                        </div>


                                        <h3>Items</h3>


                                        {detailBill.items?.length ? (

                                            <div className="shcustomer-history-table-wrapper">

                                                <table className="shcustomers-table">

                                                    <thead>
                                                        <tr>
                                                            <th>#</th>
                                                            <th>Item Details</th>
                                                            <th>Weight</th>
                                                            <th>Quantity</th>
                                                            <th>Rate</th>
                                                            <th>Amount</th>
                                                        </tr>
                                                    </thead>

                                                    <tbody>

                                                        {detailBill.items.map((it, i) => {

                                                            const itemAmount =
                                                                it.total ??
                                                                it.total_amount ??
                                                                it.amount ??
                                                                it.value ??
                                                                (
                                                                    Number(
                                                                        it.metal_amount ??
                                                                        it.gold_amount ??
                                                                        it.metal_value ??
                                                                        0
                                                                    ) +
                                                                    Number(
                                                                        it.making_amount ??
                                                                        it.making_charges ??
                                                                        it.making ??
                                                                        0
                                                                    )
                                                                );

                                                            return (
                                                                <tr key={i}>

                                                                    <td>
                                                                        {i + 1}
                                                                    </td>

                                                                    <td>
                                                                        {it.name ||
                                                                            it.item_name ||
                                                                            it.description ||
                                                                            it.product ||
                                                                            "-"}
                                                                    </td>

                                                                    <td>
                                                                        {it.weight ??
                                                                            it.net_weight ??
                                                                            it.gross_weight ??
                                                                            "-"}
                                                                    </td>

                                                                    <td>
                                                                        {it.quantity ?? it.qty ?? 1}
                                                                    </td>

                                                                    <td>
                                                                        {money(
                                                                            it.rate ?? it.price ?? 0
                                                                        )}
                                                                    </td>

                                                                    <td>
                                                                        {money(
                                                                            it.itemTotal ??
                                                                            itemAmount
                                                                        )}
                                                                    </td>

                                                                </tr>
                                                            );
                                                        })}

                                                    </tbody>

                                                </table>

                                            </div>

                                        ) : (
                                            <p>No item details saved.</p>
                                        )}


                                        {detailBill.exchange_items?.length > 0 && (

                                            <>
                                                <h3>Exchange Items</h3>

                                                <div className="shcustomer-history-table-wrapper">

                                                    <table className="shcustomers-table">

                                                        <thead>
                                                            <tr>
                                                                <th>#</th>
                                                                <th>Details</th>
                                                                <th>Weight</th>
                                                                <th>Quantity</th>
                                                                <th>Value</th>
                                                            </tr>
                                                        </thead>

                                                        <tbody>

                                                            {detailBill.exchange_items.map((it, i) => (

                                                                <tr key={i}>
                                                                    <td>{i + 1}</td>

                                                                    <td>
                                                                        {it.name ||
                                                                            it.item_name ||
                                                                            it.description ||
                                                                            "-"}
                                                                    </td>

                                                                    <td>
                                                                        {it.weight ??
                                                                            it.net_weight ??
                                                                            it.gross_weight ??
                                                                            "-"}
                                                                    </td>

                                                                    <td>
                                                                        {it.quantity ?? it.qty ?? 1}
                                                                    </td>

                                                                    <td>
                                                                        {money(
                                                                            Number(
                                                                                it.itemTotal ??
                                                                                it.item_total ??
                                                                                it.total_amount ??
                                                                                it.total ??
                                                                                it.amount ??
                                                                                it.value ??
                                                                                0
                                                                            ) > 0
                                                                                ? (
                                                                                    it.itemTotal ??
                                                                                    it.item_total ??
                                                                                    it.total_amount ??
                                                                                    it.total ??
                                                                                    it.amount ??
                                                                                    it.value
                                                                                )
                                                                                : (
                                                                                    Number(
                                                                                        it.weight ??
                                                                                        it.net_weight ??
                                                                                        it.gross_weight ??
                                                                                        0
                                                                                    ) *
                                                                                    Number(
                                                                                        it.rate ??
                                                                                        it.rate_per_gram ??
                                                                                        it.ratePerGram ??
                                                                                        it.price ??
                                                                                        0
                                                                                    )
                                                                                )
                                                                        )}
                                                                    </td>
                                                                </tr>

                                                            ))}

                                                        </tbody>

                                                    </table>

                                                </div>
                                            </>

                                        )}


                                        <h3>Bill Summary</h3>

                                        <div className="shcustomer-bill-detail-grid financial">

                                            <div>
                                                <span>Subtotal</span>
                                                <strong>{money(detailBill.subtotal)}</strong>
                                            </div>

                                            <div>
                                                <span>Discount</span>
                                                <strong>{money(detailBill.discount_amount)}</strong>
                                            </div>

                                            <div>
                                                <span>GST</span>
                                                <strong>{money(detailBill.gst_amount)}</strong>
                                            </div>

                                            <div>
                                                <span>Grand Total</span>
                                                <strong>{money(detailBill.grand_total)}</strong>
                                            </div>

                                            <div>
                                                <span>Exchange Value</span>
                                                <strong>{money(detailBill.exchange_total)}</strong>
                                            </div>

                                            <div>
                                                <span>Net Payable</span>
                                                <strong>{money(detailBill.net_payable)}</strong>
                                            </div>

                                            <div>
                                                <span>Paid</span>
                                                <strong className="shcustomer-paid">
                                                    {money(detailBill.paid_amount)}
                                                </strong>
                                            </div>

                                            <div>
                                                <span>Due</span>
                                                <strong className="shcustomer-due">
                                                    {money(detailBill.due_amount)}
                                                </strong>
                                            </div>

                                        </div>

                                    </div>


                                    <div className="shcustomer-payment-actions">

                                        <button
                                            type="button"
                                            className="shcustomer-cancel-button"
                                            onClick={() => setDetailBill(null)}
                                        >
                                            Close
                                        </button>

                                        <button
                                            type="button"
                                            className="shcustomer-submit-payment"
                                            onClick={() => printBill(detailBill)}
                                        >
                                            Print / Save PDF
                                        </button>

                                    </div>

                                </section>

                            </div>
                        )}


                        {/* RECORD PAYMENT MODAL */}

                        {selectedPaymentBill && (

                            <div className="shcustomer-modal-overlay">

                                <section
                                    className="shcustomer-payment-modal"
                                    onClick={(e) => e.stopPropagation()}
                                >

                                    <div className="shcustomer-modal-header">

                                        <div>
                                            <h2>Record Payment</h2>

                                            <p>
                                                Bill: {selectedPaymentBill.bill_number}
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setSelectedPaymentBill(null)}
                                        >
                                            ×
                                        </button>

                                    </div>


                                    <div className="shcustomer-payment-summary">

                                        <div>
                                            <span>Bill Amount</span>

                                            <strong>
                                                {money(selectedPaymentBill.grand_total)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Already Paid</span>

                                            <strong>
                                                {money(selectedPaymentBill.paid_amount)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Pending Due</span>

                                            <strong className="shcustomer-due">
                                                {money(selectedPaymentBill.due_amount)}
                                            </strong>
                                        </div>

                                    </div>


                                    <form onSubmit={handleRecordPayment}>

                                        <label>Payment Amount (₹)</label>

                                        <input
                                            type="number"
                                            min="0.01"
                                            max={Number(selectedPaymentBill.due_amount)}
                                            step="0.01"
                                            required
                                            value={paymentForm.payment_amount}
                                            onChange={(e) =>
                                                setPaymentForm({
                                                    ...paymentForm,
                                                    payment_amount: e.target.value
                                                })
                                            }
                                            placeholder="Enter amount"
                                        />


                                        <label>Payment Date</label>

                                        <input
                                            type="date"
                                            required
                                            value={paymentForm.payment_date}
                                            onChange={(e) =>
                                                setPaymentForm({
                                                    ...paymentForm,
                                                    payment_date: e.target.value
                                                })
                                            }
                                        />


                                        <label>Payment Mode</label>

                                        <select
                                            value={paymentForm.payment_mode}
                                            onChange={(e) =>
                                                setPaymentForm({
                                                    ...paymentForm,
                                                    payment_mode: e.target.value
                                                })
                                            }
                                        >
                                            <option value="CASH">Cash</option>
                                            <option value="UPI">UPI</option>
                                            <option value="BANK_TRANSFER">
                                                Bank Transfer
                                            </option>
                                            <option value="CARD">Card</option>
                                            <option value="OTHER">Other</option>
                                        </select>


                                        <label>Remarks (Optional)</label>

                                        <textarea
                                            value={paymentForm.remarks}
                                            onChange={(e) =>
                                                setPaymentForm({
                                                    ...paymentForm,
                                                    remarks: e.target.value
                                                })
                                            }
                                            placeholder="Enter payment remarks"
                                            rows="3"
                                        />


                                        {paymentMessage && (
                                            <div className="shcustomers-error">
                                                {paymentMessage}
                                            </div>
                                        )}


                                        <div className="shcustomer-payment-actions">

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSelectedPaymentBill(null)
                                                }
                                                className="shcustomer-cancel-button"
                                            >
                                                Cancel
                                            </button>

                                            <button
                                                type="submit"
                                                disabled={paymentLoading}
                                                className="shcustomer-submit-payment"
                                            >
                                                {paymentLoading
                                                    ? "Saving..."
                                                    : "Save Payment"}
                                            </button>

                                        </div>

                                    </form>

                                </section>

                            </div>
                        )}


                        {/* PAYMENT SAVED CONFIRMATION */}

                        {paymentSuccessBill && (

                            <div
                                className="shcustomer-modal-overlay"
                                onClick={() => setPaymentSuccessBill(null)}
                            >

                                <section
                                    className="shcustomer-payment-modal"
                                    onClick={(e) => e.stopPropagation()}
                                >

                                    <div className="shcustomer-modal-header">

                                        <div>
                                            <h2>✓ Payment Saved</h2>

                                            <p>
                                                {paymentSuccessBill.bill_number}
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setPaymentSuccessBill(null)}
                                        >
                                            ×
                                        </button>

                                    </div>


                                    <p className="shcustomer-payment-success-text">
                                        Payment recorded successfully.
                                        You can now print or save this bill as a PDF.
                                    </p>


                                    <div className="shcustomer-payment-actions">

                                        <button
                                            type="button"
                                            className="shcustomer-cancel-button"
                                            onClick={() => setPaymentSuccessBill(null)}
                                        >
                                            Close
                                        </button>

                                        <button
                                            type="button"
                                            className="shcustomer-submit-payment"
                                            onClick={() => printBill(paymentSuccessBill)}
                                        >
                                            Print / Save PDF
                                        </button>

                                    </div>

                                </section>

                            </div>
                        )}


                        {/* PAYMENT HISTORY MODAL */}

                        {historyBillId !== null && (

                            <div
                                className="shcustomer-modal-overlay"
                                onClick={() => setHistoryBillId(null)}
                            >

                                <section
                                    className="shcustomer-payment-modal"
                                    onClick={(e) => e.stopPropagation()}
                                >

                                    <div className="shcustomer-modal-header">

                                        <div>
                                            <h2>Payment History</h2>

                                            <p>
                                                Bill: {
                                                    customerBills.find(
                                                        (bill) =>
                                                            bill.id === historyBillId
                                                    )?.bill_number
                                                }
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setHistoryBillId(null)}
                                        >
                                            ×
                                        </button>

                                    </div>


                                    {paymentHistoryLoading ? (
                                        <p>Loading payment history...</p>
                                    ) : paymentHistory.length === 0 ? (
                                        <p className="shcustomers-empty">
                                            No payment records found.
                                        </p>
                                    ) : (

                                        <div className="shcustomer-history-table-wrapper">

                                            <table className="shcustomers-table">

                                                <thead>
                                                    <tr>
                                                        <th>Date</th>
                                                        <th>Amount</th>
                                                        <th>Mode</th>
                                                        <th>Remarks</th>
                                                    </tr>
                                                </thead>

                                                <tbody>

                                                    {paymentHistory.map((payment) => (

                                                        <tr key={payment.id}>

                                                            <td>
                                                                {formatDate(payment.payment_date)}
                                                            </td>

                                                            <td className="shcustomer-paid">
                                                                {money(payment.payment_amount)}
                                                            </td>

                                                            <td>
                                                                {payment.payment_mode}
                                                            </td>

                                                            <td>
                                                                {payment.remarks || "-"}
                                                            </td>

                                                        </tr>

                                                    ))}

                                                </tbody>

                                            </table>

                                        </div>
                                    )}

                                </section>

                            </div>
                        )}


                        {/* DELETE BILL CAPTCHA MODAL */}

                        {deleteBill && (

                            <div
                                className="shcustomer-modal-overlay"
                                onClick={() => {
                                    if (!deleteLoading) {
                                        setDeleteBill(null);
                                        setDeleteCaptcha(null);
                                    }
                                }}
                            >

                                <section
                                    className="shcustomer-payment-modal shcustomer-delete-modal"
                                    onClick={(e) => e.stopPropagation()}
                                >

                                    <div className="shcustomer-modal-header">

                                        <div>
                                            <h2>Delete Bill</h2>

                                            <p>
                                                Permanent bill deletion confirmation
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={deleteLoading}
                                            onClick={() => {
                                                setDeleteBill(null);
                                                setDeleteCaptcha(null);
                                            }}
                                        >
                                            ×
                                        </button>

                                    </div>


                                    <div className="shcustomer-delete-warning">

                                        <strong>⚠ Warning!</strong>

                                        <p>
                                            You are about to permanently delete this SH bill
                                            and its associated payment history.
                                        </p>

                                        <p>
                                            The customer record and other bills will remain
                                            unchanged.
                                        </p>

                                    </div>


                                    <div className="shcustomer-delete-bill-info">

                                        <div>
                                            <span>Bill Number</span>
                                            <strong>{deleteBill.bill_number}</strong>
                                        </div>

                                        <div>
                                            <span>Customer</span>
                                            <strong>{deleteBill.customer_name}</strong>
                                        </div>

                                        <div>
                                            <span>Bill Amount</span>
                                            <strong>{money(deleteBill.grand_total)}</strong>
                                        </div>

                                        <div>
                                            <span>Pending Due</span>
                                            <strong>{money(deleteBill.due_amount)}</strong>
                                        </div>

                                    </div>


                                    <form onSubmit={handleDeleteBill}>

                                        <label>Security Verification</label>


                                        {deleteCaptcha ? (

                                            <div className="shcustomer-captcha-box">

                                                <div className="shcustomer-captcha-question">
                                                    {deleteCaptcha.question}
                                                </div>

                                                <input
                                                    type="number"
                                                    value={deleteCaptchaAnswer}
                                                    onChange={(e) =>
                                                        setDeleteCaptchaAnswer(e.target.value)
                                                    }
                                                    placeholder="Enter CAPTCHA answer"
                                                    required
                                                />

                                            </div>

                                        ) : (
                                            <p>
                                                Generating security verification...
                                            </p>
                                        )}


                                        {deleteMessage && (
                                            <div className="shcustomers-error">
                                                {deleteMessage}
                                            </div>
                                        )}


                                        <div className="shcustomer-payment-actions">

                                            <button
                                                type="button"
                                                className="shcustomer-cancel-button"
                                                disabled={deleteLoading}
                                                onClick={() => {
                                                    setDeleteBill(null);
                                                    setDeleteCaptcha(null);
                                                }}
                                            >
                                                Cancel
                                            </button>

                                            <button
                                                type="submit"
                                                className="shcustomer-confirm-delete"
                                                disabled={
                                                    deleteLoading ||
                                                    !deleteCaptcha
                                                }
                                            >
                                                {deleteLoading
                                                    ? "Deleting..."
                                                    : "Permanently Delete"}
                                            </button>

                                        </div>

                                    </form>

                                </section>

                            </div>
                        )}

                    </section>

                </div>
            )}


            {/* ================================================= */}
            {/* WHATSAPP CLOUD API REMINDER MODAL */}
            {/* ================================================= */}

            {reminderCustomer && (

                <div
                    className="shcustomer-modal-overlay"
                    onClick={closeReminderModal}
                >

                    <section
                        className="shcustomer-payment-modal shcustomer-reminder-modal"
                        onClick={(e) => e.stopPropagation()}
                    >

                        {/* MODAL HEADER */}

                        <div className="shcustomer-modal-header">

                            <div>
                                <h2>WhatsApp Payment Reminder</h2>

                                <p>
                                    Send a WhatsApp reminder to the customer for their pending dues.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeReminderModal}
                                disabled={reminderSending}
                            >
                                ×
                            </button>

                        </div>


                        {/* CUSTOMER DETAILS */}

                        <div className="shcustomer-reminder-customer">

                            <strong>
                                {reminderCustomer.customer_name}
                            </strong>

                            {reminderDueData && (
                                <span>
                                    Pending Amount:{" "}
                                    {money(reminderDueData.totalDue)}
                                </span>
                            )}

                        </div>


                        {/* LOADING */}

                        {reminderLoading && (
                            <p>
                                Preparing WhatsApp reminder...
                            </p>
                        )}


                        {/* MOBILE NUMBER */}

                        {!reminderLoading && (

                            <>
                                <label>
                                    check and confirm the mobile number to send the WhatsApp reminder:
                                </label>

                                <input
                                    type="tel"
                                    value={reminderPhone}
                                    maxLength={13}
                                    placeholder="Enter 10-digit mobile number"
                                    disabled={
                                        reminderMobileConfirmed ||
                                        reminderSending
                                    }
                                    onChange={(e) => {
                                        setReminderPhone(e.target.value);
                                        setReminderError("");
                                    }}
                                />

                                <p className="shcustomer-reminder-hint">
                                    Mobile number should be a valid 10-digit Indian number. The reminder will be sent to this number via WhatsApp.
                                </p>
                            </>

                        )}


                        {/* ERROR */}

                        {reminderError && (
                            <div className="shcustomers-error">
                                {reminderError}
                            </div>
                        )}


                        {/* MESSAGE PREVIEW */}

                        {reminderMobileConfirmed && reminderDueData && (

                            <div className="shcustomer-reminder-message">

                                <h3>
                                    WhatsApp Message Preview
                                </h3>

                                <pre>
                                    {getMarathiReminderMessage()}
                                </pre>

                            </div>

                        )}


                        {/* ACTION BUTTONS */}

                        <div className="shcustomer-payment-actions">

                            {!reminderMobileConfirmed ? (

                                <>

                                    <button
                                        type="button"
                                        className="shcustomer-cancel-button"
                                        onClick={closeReminderModal}
                                        disabled={
                                            reminderSending ||
                                            reminderLoading
                                        }
                                    >
                                        Cancel
                                    </button>


                                    <button
                                        type="button"
                                        className="shcustomer-submit-payment"
                                        onClick={confirmReminderMobile}
                                        disabled={
                                            reminderLoading ||
                                            !reminderDueData
                                        }
                                    >
                                        Confirm Mobile Number
                                    </button>

                                </>

                            ) : (

                                <>

                                    <button
                                        type="button"
                                        className="shcustomer-cancel-button"
                                        onClick={() => {
                                            setReminderMobileConfirmed(false);
                                            setReminderError("");
                                        }}
                                        disabled={reminderSending}
                                    >
                                        Edit Number
                                    </button>


                                    <button
                                        type="button"
                                        className="shcustomer-whatsapp-button"
                                        onClick={sendWhatsAppDueReminder}
                                        disabled={reminderSending}
                                    >
                                        {reminderSending
                                            ? "Sending..."
                                            : "Send WhatsApp Reminder"}
                                    </button>

                                </>

                            )}

                        </div>


                        {reminderMobileConfirmed && (
                            <p className="shcustomer-reminder-hint">
                                Check all details before sending. The message will be sent to the confirmed mobile number.
                            </p>
                        )}

                    </section>

                </div>
            )}

        </main>
    );

}