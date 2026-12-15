export interface SmsSender {
  sendOtp(phone: string, code: string): Promise<void>;
}

export class SmsNotConfiguredError extends Error {
  constructor() {
    super("SMS provider is not configured");
    this.name = "SmsNotConfiguredError";
  }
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

export function createSmsSender(): SmsSender {
  const provider = (process.env.SMS_PROVIDER ?? "console").trim().toLowerCase();
  if (provider === "http") {
    const url = process.env.SMS_HTTP_URL?.trim();
    if (!url) throw new SmsNotConfiguredError();
    return new HttpSmsSender(url, process.env.SMS_HTTP_TOKEN?.trim());
  }
  if (provider === "console") {
    if (process.env.NODE_ENV === "production") {
      throw new SmsNotConfiguredError();
    }
    return new ConsoleSmsSender();
  }
  throw new SmsNotConfiguredError();
}
