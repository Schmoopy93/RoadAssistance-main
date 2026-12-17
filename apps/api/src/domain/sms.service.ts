export interface SmsSender {
  sendOtp(phone: string, code: string): Promise<void>;
}

export class SmsNotConfiguredError extends Error {
  constructor() {
    super("SMS provider is not configured");
    this.name = "SmsNotConfiguredError";
  }
}

/** Demo / Fly simulacija bez pravog SMS gateway-a. */
export function isSmsSimulationEnabled(): boolean {
  const flag = (process.env.SMS_SIMULATION ?? process.env.OTP_SIMULATION ?? "").trim().toLowerCase();
  return flag === "true" || flag === "1" || flag === "yes";
}

function normalizePhoneE164(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (phone.trim().startsWith("+") && digits.length >= 8) {
    return `+${digits}`;
  }
  if (digits.startsWith("381") && digits.length >= 11) {
    return `+${digits}`;
  }
  if (digits.startsWith("0") && digits.length >= 9) {
    return `+381${digits.slice(1)}`;
  }
  if (digits.length >= 8) {
    return `+381${digits}`;
  }
  return phone.trim();
}

class ConsoleSmsSender implements SmsSender {
  async sendOtp(phone: string, code: string): Promise<void> {
    console.info(`[sms] OTP for ${phone}: ${code}`);
  }
}

class HttpSmsSender implements SmsSender {
  constructor(
    private readonly url: string,
    private readonly token?: string
  ) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    const response = await fetch(this.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
      },
      body: JSON.stringify({ phone, code, message: `Krećem kod: ${code}` }),
    });
    if (!response.ok) {
      throw new Error(`SMS provider failed with status ${response.status}`);
    }
  }
}

/** Twilio Messages API preko fetch — bez dodatnog npm paketa. */
class TwilioSmsSender implements SmsSender {
  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly fromNumber: string
  ) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    const to = normalizePhoneE164(phone);
    const body = new URLSearchParams({
      To: to,
      From: this.fromNumber,
      Body: `Krećem kod: ${code}. Važi 5 minuta.`,
    });
    const url = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`;
    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString("base64");
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Twilio SMS failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`);
    }
  }
}

export function createSmsSender(): SmsSender {
  // --- SIMULACIJA (trenutno aktivna): kod u konzoli + debugCode u API ---
  // Kad bude pravi SMS: zameni ovaj return blokom ispod (Twilio/HTTP).
  return new ConsoleSmsSender();

  /*
  // --- PRAVI SMS (Twilio / HTTP) — uključiti kad bude spreman gateway ---
  const provider = (process.env.SMS_PROVIDER ?? "console").trim().toLowerCase();

  if (provider === "twilio" && !isSmsSimulationEnabled()) {
    const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const fromNumber = process.env.TWILIO_FROM_NUMBER?.trim();
    if (!accountSid || !authToken || !fromNumber) {
      throw new SmsNotConfiguredError();
    }
    return new TwilioSmsSender(accountSid, authToken, fromNumber);
  }

  if (provider === "http" && !isSmsSimulationEnabled()) {
    const url = process.env.SMS_HTTP_URL?.trim();
    if (!url) throw new SmsNotConfiguredError();
    return new HttpSmsSender(url, process.env.SMS_HTTP_TOKEN?.trim());
  }

  if (provider === "console" || isSmsSimulationEnabled()) {
    if (process.env.NODE_ENV === "production" && !isSmsSimulationEnabled()) {
      throw new SmsNotConfiguredError();
    }
    return new ConsoleSmsSender();
  }

  throw new SmsNotConfiguredError();
  */
}
