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

  // Pravi HTTP SMS (Infobip i sl.) — ostaje za kasnije.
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
}
