import { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import { WebView } from "react-native-webview";
import type { Coordinates } from "@krecem/shared";
import { resolveMobileApiUrl } from "./src/api-config";

const API_URL = resolveMobileApiUrl(process.env.EXPO_PUBLIC_API_URL, Constants.expoConfig?.hostUri);

type Role = "customer" | "provider";
type Screen = "home" | "login" | "catalog" | "request" | "tracking" | "provider";

interface JobType {
  code: string;
  label: string;
  value?: string;
}

interface Vertical {
  code: string;
  label: string;
  jobTypes: JobType[];
}

interface Question {
  id: string;
  label: string;
  required?: boolean;
}

interface RequestView {
  id: string;
  status: string;
  category: string;
  quoteAmount: number;
  etaMinutes?: number;
  provider?: { name: string; latitude?: number; longitude?: number } | null;
  completionPin?: string | null;
  latitude?: number;
  longitude?: number;
}

interface Offer {
  request: {
    id: string;
    category: string;
    quoteAmount: number;
    status?: string;
  };
}

interface ProviderRequest {
  id: string;
  category: string;
  status: string;
  quoteAmount: number;
  latitude: number;
  longitude: number;
}

async function api<T>(path: string, options: RequestInit & { token?: string | null; role?: Role } = {}): Promise<T> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-client": "mobile",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.token) {
    if (options.role === "provider") headers["x-provider-token"] = options.token;
    else headers.authorization = `Bearer ${options.token}`;
  }
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include" });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(data?.error || `Greška (${response.status})`);
  return data as T;
}

async function readStored(key: string) {
  if (Platform.OS === "web") {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  }
  return SecureStore.getItemAsync(key);
}

async function writeStored(key: string, value: string | null) {
  if (Platform.OS === "web") {
    if (typeof localStorage === "undefined") return;
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    return;
  }
  if (value) await SecureStore.setItemAsync(key, value);
  else await SecureStore.deleteItemAsync(key);
}

function trackingMapHtml(
  user: { latitude: number; longitude: number },
  provider: { latitude: number; longitude: number },
  route: Array<[number, number]>
) {
  const points = route.length > 1 ? route : [
    [provider.latitude, provider.longitude],
    [user.latitude, user.longitude],
  ];
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#map{height:100%;margin:0}</style>
</head>
<body>
<div id="map"></div>
<script>
const user = [${user.latitude}, ${user.longitude}];
const provider = [${provider.latitude}, ${provider.longitude}];
const points = ${JSON.stringify(points)};
const map = L.map('map');
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap',
  maxZoom: 19
}).addTo(map);
L.marker(user).addTo(map).bindPopup('Vaša lokacija');
L.marker(provider).addTo(map).bindPopup('Majstor');
const line = L.polyline(points, { color: '#4f8ef7', weight: 4 }).addTo(map);
map.fitBounds(line.getBounds(), { padding: [24, 24] });
</script>
</body>
</html>`;
}

export default function App() {
  const scheme = useColorScheme();
  const dark = scheme === "dark";
  const colors = dark
    ? { bg: "#0f1724", card: "#172033", text: "#f4f7fb", muted: "#a8b3c7", border: "#2a3850", accent: "#4f8ef7" }
    : { bg: "#f7f3ee", card: "#ffffff", text: "#1c1917", muted: "#6b645d", border: "#e7e0d8", accent: "#ea580c" };

  const [screen, setScreen] = useState<Screen>("home");
  const [role, setRole] = useState<Role>("customer");
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [providerToken, setProviderToken] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  const [verticals, setVerticals] = useState<Vertical[]>([]);
  const [selectedJob, setSelectedJob] = useState<JobType | null>(null);
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [locationLabel, setLocationLabel] = useState("Lokacija nije izabrana");
  const [address, setAddress] = useState("");
  const [quote, setQuote] = useState<{ amount: number; etaMinutes: number } | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<string | null>(null);
  const [request, setRequest] = useState<RequestView | null>(null);
  const [pin, setPin] = useState("");
  const [rating, setRating] = useState(5);
  const [tracking, setTracking] = useState<{
    latitude: number;
    longitude: number;
    etaMinutes: number;
    distanceKm?: number;
    routeGeometry?: Array<[number, number]>;
  } | null>(null);

  const [provider, setProvider] = useState<{ id: string; name: string; workStatus: string; verificationStatus: string } | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [providerRequests, setProviderRequests] = useState<ProviderRequest[]>([]);
  const [providerPin, setProviderPin] = useState("");
  const locationWatch = useRef<Location.LocationSubscription | null>(null);

  const styles = useMemo(() => createStyles(colors), [dark]);

  useEffect(() => {
    void Promise.all([
      readStored("krecem.customerToken"),
      readStored("krecem.providerToken"),
    ]).then(([customer, providerSession]) => {
      if (customer) setCustomerToken(customer);
      if (providerSession) setProviderToken(providerSession);
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!providerToken) return;
    api<{ provider?: NonNullable<typeof provider> } & NonNullable<typeof provider>>("/api/v1/providers/me", {
      token: providerToken,
      role: "provider",
    })
      .then((data) => setProvider(data.provider ?? data))
      .catch(() => {
        setProviderToken(null);
        void writeStored("krecem.providerToken", null);
      });
  }, [providerToken]);

  useEffect(() => {
    api<{ verticals: Vertical[] }>("/api/v1/catalog")
      .then((data) => setVerticals(data.verticals))
      .catch(() => setStatus("Katalog trenutno nije dostupan."));
  }, []);

  useEffect(() => {
    if (!request || screen !== "tracking" || !customerToken) return;
    const load = async () => {
      try {
        const data = await api<RequestView>(`/api/v1/requests/${request.id}`, { token: customerToken });
        setRequest(data);
        if (data.completionPin) setPin(data.completionPin);
        if (["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(data.status)) {
          const loc = await api<{
            latitude: number;
            longitude: number;
            etaMinutes: number;
            distanceKm?: number;
            routeGeometry?: Array<[number, number]>;
          }>(
            `/api/v1/requests/${request.id}/location`,
            { token: customerToken }
          ).catch(() => null);
          if (loc) setTracking(loc);
        }
      } catch {
        // Next poll retries.
      }
    };
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [request?.id, screen, customerToken]);

  useEffect(() => {
    if (!providerToken || !provider || screen !== "provider") return;
    const load = async () => {
      try {
        const [offerData, requestData] = await Promise.all([
          api<{ offers: Offer[] }>("/api/v1/providers/me/offers", { token: providerToken, role: "provider" }),
          api<{ requests: ProviderRequest[] }>("/api/v1/providers/me/requests", { token: providerToken, role: "provider" }),
        ]);
        setOffers(offerData.offers);
        setProviderRequests(requestData.requests);
      } catch {
        // Next poll retries.
      }
    };
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [providerToken, provider?.id, screen]);

  useEffect(() => () => locationWatch.current?.remove(), []);

  async function sendOtp() {
    try {
      const data = await api<{ debugCode?: string }>("/api/v1/auth/otp/send", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      setOtpSent(true);
      if (data.debugCode) setCode(data.debugCode);
      setStatus(data.debugCode ? `Kod (simulacija): ${data.debugCode}` : "Kod je poslat.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Kod nije poslat.");
    }
  }

  async function verifyOtp() {
    try {
      const data = await api<{ sessionToken?: string }>("/api/v1/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ phone, code }),
      });
      if (!data.sessionToken) throw new Error("Sesija nije vraćena.");
      setCustomerToken(data.sessionToken);
      await writeStored("krecem.customerToken", data.sessionToken);
      setStatus("Prijava je uspešna.");
      setScreen("catalog");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Prijava nije uspela.");
    }
  }

  async function loginProvider() {
    try {
      const data = await api<{ sessionToken?: string; provider: NonNullable<typeof provider> }>("/api/v1/providers/session", {
        method: "POST",
        body: JSON.stringify({ phone, password }),
      });
      if (!data.sessionToken) throw new Error("Sesija nije vraćena.");
      setProviderToken(data.sessionToken);
      await writeStored("krecem.providerToken", data.sessionToken);
      setProvider(data.provider);
      setScreen("provider");
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Prijava nije uspela.");
    }
  }

  async function useGps() {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      setStatus("Dozvoli pristup lokaciji ili unesi adresu.");
      return;
    }
    const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setLocation({ latitude: current.coords.latitude, longitude: current.coords.longitude });
    setLocationLabel(`GPS · ${current.coords.latitude.toFixed(5)}, ${current.coords.longitude.toFixed(5)}`);
  }

  async function findAddress() {
    if (address.trim().length < 3) {
      setStatus("Unesi bar 3 znaka adrese.");
      return;
    }
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=rs&limit=1&q=${encodeURIComponent(address.trim())}`;
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    const data = await response.json() as Array<{ display_name: string; lat: string; lon: string }>;
    if (!data[0]) {
      setStatus("Adresa nije pronađena.");
      return;
    }
    setLocation({ latitude: Number(data[0].lat), longitude: Number(data[0].lon) });
    setLocationLabel(data[0].display_name);
  }

  async function chooseJob(job: JobType) {
    setSelectedJob(job);
    setQuote(null);
    setAnswers({});
    const category = job.value || job.code;
    const data = await api<{ questions: Question[] }>(`/api/v1/requests/intake-questions?category=${encodeURIComponent(category)}`);
    setQuestions(data.questions);
    setScreen("request");
  }

  async function calculateQuote() {
    if (!selectedJob || !location) {
      setStatus("Izaberi uslugu i lokaciju.");
      return;
    }
    try {
      const data = await api<{ amount: number; etaMinutes: number }>("/api/v1/quotes", {
        method: "POST",
        body: JSON.stringify({
          category: selectedJob.value || selectedJob.code,
          location,
        }),
      });
      setQuote(data);
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Cena nije izračunata.");
    }
  }

  async function pickPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted && Platform.OS !== "web") {
      setStatus("Dozvoli pristup fotografijama da bi dodao sliku kvara.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.4,
      base64: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (!asset.base64) {
      setStatus("Fotografija nije pročitana.");
      return;
    }
    const mime = asset.mimeType === "image/png" || asset.mimeType === "image/webp"
      ? asset.mimeType
      : "image/jpeg";
    const dataUrl = `data:${mime};base64,${asset.base64}`;
    if (dataUrl.length > 900_000) {
      setStatus("Fotografija je prevelika. Izaberi manju fotografiju.");
      return;
    }
    setPhoto(dataUrl);
    setStatus("");
  }

  async function sendRequest() {
    if (!selectedJob || !location || !quote || !customerToken) return;
    if (!photo) {
      setStatus("Dodaj fotografiju pre slanja zahteva.");
      return;
    }
    try {
      const data = await api<RequestView>("/api/v1/requests", {
        method: "POST",
        token: customerToken,
        body: JSON.stringify({
          category: selectedJob.value || selectedJob.code,
          location,
          intakePhotos: [photo],
          intakeAnswers: answers,
        }),
      });
      setRequest(data);
      setScreen("tracking");
      setStatus("Zahtev je poslat.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Zahtev nije poslat.");
    }
  }

  async function completeRequest() {
    if (!request || !customerToken) return;
    try {
      await api(`/api/v1/requests/${request.id}/complete`, {
        method: "POST",
        token: customerToken,
        body: JSON.stringify({ pin, rating }),
      });
      setStatus("Posao je završen i ocena je sačuvana.");
      setRequest({ ...request, status: "COMPLETED" });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Završetak nije uspeo.");
    }
  }

  async function providerAction(path: string, body?: object) {
    if (!providerToken) return;
    try {
      await api(path, {
        method: "POST",
        token: providerToken,
        role: "provider",
        body: body ? JSON.stringify(body) : undefined,
      });
      setStatus("Promena je sačuvana.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Promena nije uspela.");
    }
  }

  async function setAvailability(next: "ONLINE_AVAILABLE" | "OFFLINE") {
    if (!provider || !providerToken) return;
    try {
      const updated = await api<NonNullable<typeof provider>>(`/api/v1/providers/${provider.id}/status`, {
        method: "POST",
        token: providerToken,
        role: "provider",
        body: JSON.stringify({ status: next }),
      });
      setProvider({ ...provider, ...updated });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Status nije promenjen.");
    }
  }

  async function shareLocation(requestId: string) {
    if (!provider || !providerToken) return;
    locationWatch.current?.remove();
    locationWatch.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 20 },
      (position) => {
        void api(`/api/v1/providers/${provider.id}/location`, {
          method: "POST",
          token: providerToken,
          role: "provider",
          body: JSON.stringify({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }),
        }).catch(() => undefined);
      }
    );
    setStatus(`Lokacija se šalje za zahtev ${requestId.slice(0, 8)}.`);
  }

  const button = (label: string, onPress: () => void, secondary = false, disabled = false, accessibilityLabel?: string) => (
    <TouchableOpacity
      style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
    >
      <Text style={[styles.buttonText, secondary && { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style={dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <Text style={styles.brand}>Krećem</Text>
          {screen !== "home" && (
            <TouchableOpacity onPress={() => setScreen("home")}>
              <Text style={styles.link}>Početna</Text>
            </TouchableOpacity>
          )}
        </View>

        {screen === "home" && (
          <View style={styles.card}>
            <Text style={styles.title}>Mirna glava, usluga stiže</Text>
            {button("Potrebna mi je usluga", () => {
              setRole("customer");
              setScreen(customerToken ? "catalog" : "login");
            })}
            {button("Prijava za majstore", () => {
              setRole("provider");
              setScreen(providerToken ? "provider" : "login");
            }, true)}
          </View>
        )}

        {screen === "login" && role === "customer" && (
          <View style={styles.card}>
            <Text style={styles.heading}>Prijava telefonom</Text>
            <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Telefon" keyboardType="phone-pad" placeholderTextColor={colors.muted} />
            {button("Pošalji kod", () => void sendOtp(), true)}
            {otpSent && (
              <>
                <TextInput style={styles.input} value={code} onChangeText={setCode} placeholder="Kod" keyboardType="number-pad" placeholderTextColor={colors.muted} />
                {button("Potvrdi kod", () => void verifyOtp())}
              </>
            )}
          </View>
        )}

        {screen === "login" && role === "provider" && (
          <View style={styles.card}>
            <Text style={styles.heading}>Prijava majstora</Text>
            <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Telefon" keyboardType="phone-pad" placeholderTextColor={colors.muted} />
            <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Lozinka" secureTextEntry placeholderTextColor={colors.muted} />
            {button("Prijavi se", () => void loginProvider())}
          </View>
        )}

        {screen === "catalog" && (
          <View style={styles.card}>
            <Text style={styles.heading}>Izaberi uslugu</Text>
            {verticals.map((vertical) => (
              <View key={vertical.code} style={styles.group}>
                <Text style={styles.groupTitle}>{vertical.label}</Text>
                {vertical.jobTypes.map((job) => (
                  <TouchableOpacity key={job.code} style={styles.row} onPress={() => void chooseJob(job)}>
                    <Text style={styles.rowText}>{job.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ))}
          </View>
        )}

        {screen === "request" && selectedJob && (
          <View style={styles.card}>
            <Text style={styles.heading}>{selectedJob.label}</Text>
            <Text style={styles.muted}>{locationLabel}</Text>
            {button("Koristi GPS", () => void useGps(), true)}
            <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Ili unesi adresu" placeholderTextColor={colors.muted} />
            {button("Pronađi adresu", () => void findAddress(), true)}
            {button("Prikaži cenu i ETA", () => void calculateQuote(), true)}
            {quote && (
              <Text style={styles.price}>{quote.amount.toLocaleString("sr-Latn-RS")} RSD · ETA {quote.etaMinutes} min</Text>
            )}
            {questions.map((question) => (
              <View key={question.id}>
                <Text style={styles.muted}>{question.label}</Text>
                <TextInput
                  style={styles.input}
                  value={answers[question.id] ?? ""}
                  onChangeText={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
                  placeholderTextColor={colors.muted}
                />
              </View>
            ))}
            {button(photo ? "Fotografija je dodata" : "Dodaj fotografiju", () => void pickPhoto(), true)}
            {button("Pošalji zahtev", () => void sendRequest(), false, !quote)}
            {button("Nazad na usluge", () => setScreen("catalog"), true)}
            {button("↪", () => {
              setCustomerToken(null);
              void writeStored("krecem.customerToken", null);
              setScreen("home");
            }, true, false, "Odjava")}
          </View>
        )}

        {screen === "tracking" && request && (
          <View style={styles.card}>
            <Text style={styles.heading}>Zahtev {request.id.slice(0, 8)}</Text>
            <Text style={styles.price}>Status: {request.status}</Text>
            {request.provider?.name && <Text style={styles.muted}>Majstor: {request.provider.name}</Text>}
            {tracking && (
              <>
                <Text style={styles.muted}>ETA: {tracking.etaMinutes} min</Text>
                {tracking.distanceKm != null && <Text style={styles.muted}>Udaljenost: {tracking.distanceKm} km</Text>}
                <Text style={styles.muted}>
                  Lokacija majstora: {tracking.latitude.toFixed(5)}, {tracking.longitude.toFixed(5)}
                </Text>
                {request.latitude != null && request.longitude != null && (
                  <WebView
                    style={styles.map}
                    originWhitelist={["*"]}
                    source={{
                      html: trackingMapHtml(
                        { latitude: Number(request.latitude), longitude: Number(request.longitude) },
                        { latitude: tracking.latitude, longitude: tracking.longitude },
                        tracking.routeGeometry ?? []
                      ),
                    }}
                  />
                )}
              </>
            )}
            {["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(request.status) && (
              <>
                {request.completionPin && (
                  <Text style={styles.price}>PIN za završetak: {request.completionPin}</Text>
                )}
                <TextInput style={styles.input} value={pin} onChangeText={setPin} placeholder="PIN za završetak" keyboardType="number-pad" placeholderTextColor={colors.muted} />
                <View style={styles.rating}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <TouchableOpacity key={value} onPress={() => setRating(value)} style={[styles.star, rating === value && styles.starActive]}>
                      <Text style={styles.rowText}>{value}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {button("Završi posao i oceni", () => void completeRequest())}
              </>
            )}
          </View>
        )}

        {screen === "provider" && provider && (
          <View style={styles.card}>
            <Text style={styles.heading}>{provider.name}</Text>
            <Text style={styles.muted}>Status: {provider.workStatus} · Verifikacija: {provider.verificationStatus}</Text>
            {button(provider.workStatus === "ONLINE_AVAILABLE" ? "Isključi dostupnost" : "Uključi dostupnost", () =>
              void setAvailability(provider.workStatus === "ONLINE_AVAILABLE" ? "OFFLINE" : "ONLINE_AVAILABLE"), true)}

            <Text style={styles.groupTitle}>Ponude</Text>
            {offers.length === 0 && <Text style={styles.muted}>Nema novih ponuda.</Text>}
            {offers.map((offer) => (
              <View key={offer.request.id} style={styles.row}>
                <Text style={styles.rowText}>{offer.request.category} · {offer.request.quoteAmount} RSD</Text>
                {button("Prihvati", () => void providerAction(`/api/v1/requests/${offer.request.id}/accept`), false)}
                {button("Odbij", () => void providerAction(`/api/v1/requests/${offer.request.id}/decline`), true)}
              </View>
            ))}

            <Text style={styles.groupTitle}>Moji zahtevi</Text>
            {providerRequests.filter((item) => ["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(item.status)).map((item) => (
              <View key={item.id} style={styles.row}>
                <Text style={styles.rowText}>{item.category} · {item.status}</Text>
                {item.status === "ASSIGNED" && button("Krenuo sam", () => void providerAction(`/api/v1/requests/${item.id}/en-route`), true)}
                {item.status === "EN_ROUTE" && button("Stigao sam", () => void providerAction(`/api/v1/requests/${item.id}/on-site`), true)}
                {button("Šalji lokaciju", () => void shareLocation(item.id), true)}
                <TextInput style={styles.input} value={providerPin} onChangeText={setProviderPin} placeholder="PIN klijenta" keyboardType="number-pad" placeholderTextColor={colors.muted} />
                {button("Završi", () => void providerAction(`/api/v1/requests/${item.id}/provider-complete`, { pin: providerPin }))}
              </View>
            ))}
            {button("↪", () => {
              void api("/api/v1/providers/session", {
                method: "DELETE",
                token: providerToken,
                role: "provider",
              }).catch(() => undefined);
              locationWatch.current?.remove();
              setProviderToken(null);
              setProvider(null);
              void writeStored("krecem.providerToken", null);
              setScreen("home");
            }, true, false, "Odjava")}
          </View>
        )}

        {status ? <Text style={styles.status}>{status}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: { bg: string; card: string; text: string; muted: string; border: string; accent: string }) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    content: { padding: 20, gap: 12 },
    top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
    brand: { color: colors.accent, fontWeight: "800", fontSize: 22 },
    link: { color: colors.accent, fontWeight: "700" },
    card: { backgroundColor: colors.card, borderRadius: 20, padding: 18, gap: 10, borderWidth: 1, borderColor: colors.border },
    title: { fontSize: 30, lineHeight: 36, fontWeight: "800", color: colors.text },
    heading: { fontSize: 22, fontWeight: "800", color: colors.text },
    input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 48, paddingHorizontal: 12, color: colors.text, marginTop: 6 },
    button: { backgroundColor: colors.accent, borderRadius: 12, minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 8, paddingHorizontal: 12 },
    secondaryButton: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.border },
    disabled: { opacity: 0.5 },
    buttonText: { color: "#ffffff", fontWeight: "800" },
    muted: { color: colors.muted },
    price: { color: colors.text, fontWeight: "800", fontSize: 18 },
    group: { gap: 6, marginTop: 8 },
    groupTitle: { color: colors.text, fontWeight: "800", marginTop: 8 },
    row: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, gap: 4 },
    rowText: { color: colors.text },
    status: { marginTop: 12, color: colors.muted, textAlign: "center" },
    map: { height: 260, borderRadius: 12, overflow: "hidden", marginTop: 8 },
    rating: { flexDirection: "row", gap: 8 },
    star: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10 },
    starActive: { borderColor: colors.accent },
  });
}
