export interface PaymentGatewayStatus {
  gatewayConnected: boolean;
  provider: string | null;
  promptpayConnected: boolean;
  smtpConnected: boolean;
  message: string;
}

export function getIntegrationsStatus(): PaymentGatewayStatus {
  const provider = process.env.PAYMENT_GATEWAY_PROVIDER?.trim() || '';
  const apiKey = process.env.PAYMENT_GATEWAY_API_KEY?.trim() || '';
  const promptpayId = process.env.PROMPTPAY_ID?.trim() || '';
  const smtpHost = process.env.SMTP_HOST?.trim() || '';
  const smtpUser = process.env.SMTP_USER?.trim() || '';

  const gatewayConnected = Boolean(provider && apiKey);
  const promptpayConnected = Boolean(promptpayId);
  const smtpConnected = Boolean(smtpHost && smtpUser);

  const missing: string[] = [];
  if (!gatewayConnected) missing.push('Payment Gateway');
  if (!promptpayConnected) missing.push('PromptPay QR');

  return {
    gatewayConnected,
    provider: gatewayConnected ? provider : null,
    promptpayConnected,
    smtpConnected,
    message:
      missing.length === 0
        ? `เชื่อมต่อ ${provider} และ PromptPay QR พร้อมใช้งาน`
        : `ยังไม่ได้เชื่อมต่อ ${missing.join(' และ ')} — สามารถส่งคำขอเติมเงินเพื่อรอผู้ดูแลระบบตรวจสอบอนุมัติได้`,
  };
}
