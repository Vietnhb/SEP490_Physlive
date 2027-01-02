import axiosClient from "../../../shared/api/client";
import axios from "axios";
import { API_URL } from "../../../config/api";
import type { PlanQuote } from "../../school/types";

export type ManagedPlan = LicensePlan & { active: boolean };

export const adminPlans = () => axiosClient.get<ManagedPlan[]>("/admin/plans").then(r => r.data);

export const saveManagedPlan = (payload: ManagedPlan, editing: boolean) =>
  (editing ? axiosClient.put<ManagedPlan>(`/admin/plans/${payload.code}`, payload) : axiosClient.post<ManagedPlan>("/admin/plans", payload)).then(r => r.data);

export type PaymentNotification = { id: string; schoolName: string; planCode: string; amountVnd: number; paidAt: string; status: string };

export const paymentNotifications = () => axiosClient.get<PaymentNotification[]>("/admin/payment-notifications").then(r => r.data);

export type PaymentPeriod = "DAY" | "MONTH" | "QUARTER" | "YEAR";
export type PaymentStatus = "PAID" | "PENDING" | "FAILED" | "REQUIRES_REVIEW";
export type PaymentPeriodFilter = { period: PaymentPeriod; year: number; month?: number; quarter?: number; date?: string; timezone: string };
export type AdminPayment = { id: string; schoolName: string; managerEmail: string; planCode: string; previousPlanCode: string | null; purpose: string; amountVnd: number; status: string; createdAt: string; paidAt: string | null; /** Recorded when an operator gave the school its plan, not paid through VNPAY. */ byOperator?: boolean };
export type PaymentAnalytics = {
    period: PaymentPeriod;
    year: number;
    month: number | null;
    quarter: number | null;
    timezone: string;
    from: string;
    to: string;
    kpis: { grossPaidVnd: number; paidTransactions: number; pendingTransactions: number; reviewTransactions: number; failedTransactions: number; totalTransactions: number };
    trend: Array<{ key: string; label: string; revenueVnd: number; transactions: number }>;
    packages: Array<{ planCode: string; revenueVnd: number; transactions: number }>;
    statuses: Array<{ status: PaymentStatus; transactions: number }>;
};


export const reconcileAdminPayment = (id: string) =>
    axiosClient.post<{ status: string }>(`/admin/payments/${id}/reconcile`).then(response => response.data);

export type LicensePlan = {
    code: string; name: string; description: string; annualPriceVnd: number;
    studentQuota: number; monthlyTokenQuota: number | null;
};

export const getRegistrationPlans = () =>
    axios.get<LicensePlan[]>(`${API_URL}/auth/plans`).then(response => response.data);

type SchoolCheckout = { planCode: string; schoolName: string; schoolCode: string; address: string; fullName: string; email: string; phoneNumber: string; password: string };

type CheckoutResult = { paymentId: string; paymentUrl: string | null };

export const createSchoolCheckout = (payload: SchoolCheckout) =>
    axios.post<CheckoutResult>(`${API_URL}/auth/school-checkout`, payload).then(response => response.data);

/** Used email or registered school, checked before the payment step: field name → message, empty when free. */
export const checkSchoolRegistration = (payload: { email: string; schoolCode: string; schoolName: string }) =>
    axios.post<Partial<Record<"email" | "schoolCode" | "schoolName", string>>>(`${API_URL}/auth/school-checkout/check`, payload).then(response => response.data);

export const recoverSchoolCheckout = (email: string, password: string) =>
    axios.post<CheckoutResult>(`${API_URL}/auth/school-checkout/recover`, { email, password }).then(response => response.data);

/** Back from VNPAY: the server settles the payment now, from what VNPAY signed on this page's address (`returned`). */
export const confirmSchoolPayment = (id: string, returned: Record<string, string> = {}) =>
    axios.post<{ status: "PENDING" | "PAID" | "FAILED" | "EXPIRED" | "REQUIRES_REVIEW" }>(`${API_URL}/auth/payments/${encodeURIComponent(id)}/confirm`, returned).then(response => response.data);

export const quoteSchoolPlan = (planCode: string) => axiosClient.post<PlanQuote>("/school/billing/quote", { planCode }).then(r => r.data);

export const purchaseSchoolPlan = (planCode: string, expectedAmountVnd: number) => axiosClient.post<CheckoutResult>("/school/billing/checkout", { planCode, expectedAmountVnd }).then(r => r.data);
