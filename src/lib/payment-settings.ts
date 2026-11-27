export interface PaymentAccountsSettings {
  baridimob: {
    rip: string;
    holder: string;
  };
  ccp: {
    account: string;
    cle: string;
    holder: string;
  };
  redotpay: {
    id: string;
  };
  flexy: {
    phone: string;
    feePercent: number;
  };
  whatsapp?: string;
  defaultMarginPercent: number;
}

export const DEFAULT_PAYMENT_SETTINGS: PaymentAccountsSettings = {
  baridimob: {
    rip: "00799999000000000012",
    holder: "JIN'S STORE",
  },
  ccp: {
    account: "12345678",
    cle: "99",
    holder: "JIN'S STORE",
  },
  redotpay: {
    id: "123456789",
  },
  flexy: {
    phone: "06 52 42 69 86",
    feePercent: 20,
  },
  whatsapp: "+213550000000",
  defaultMarginPercent: 18,
};

export function isFlexyMethod(methodId?: string | null, methodName?: string | null): boolean {
  const id = (methodId || "").toLowerCase();
  const name = (methodName || "").toLowerCase();
  return id === "flexy" || name.includes("flexy");
}

/**
 * Computes the total Flexy amount including operator fee and anti-Maktivi (+10 DA on multiples of 500 DA).
 */
export function calculateFlexyTotal(
  baseAmountDzd: number,
  feePercent: number = DEFAULT_PAYMENT_SETTINGS.flexy.feePercent
) {
  const baseAmount = Math.max(0, Math.round(baseAmountDzd));
  const safeFeePercent = Math.max(0, Math.min(100, Number(feePercent) || 0));
  const baseFee = Math.round(baseAmount * (safeFeePercent / 100));
  const rawTotal = baseAmount + baseFee;
  const antiMaktiviExtra = rawTotal >= 500 && rawTotal % 500 === 0 ? 10 : 0;
  const totalFee = baseFee + antiMaktiviExtra;
  const finalTotal = rawTotal + antiMaktiviExtra;

  return {
    baseAmount,
    feePercent: safeFeePercent,
    baseFee,
    rawTotal,
    antiMaktiviExtra,
    totalFee,
    finalTotal,
  };
}
