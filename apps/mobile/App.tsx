import { useState } from "react";
import { SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import * as Location from "expo-location";
import type { Coordinates, Quote } from "@pomoc-na-putu/shared";
import { createRequestPayload, resolveMobileApiUrl } from "./src/api-config";

const API_URL = resolveMobileApiUrl(process.env.EXPO_PUBLIC_API_URL, Constants.expoConfig?.hostUri);

export default function App() {
  const [category, setCategory] = useState("Izgorela guma");
  const [status, setStatus] = useState("Spremno");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [loadingLocation, setLoadingLocation] = useState(false);

  async function calculateQuote() {
    setLoadingLocation(true);
    setStatus("Tražim dozvolu za lokaciju...");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setStatus("Dozvoli pristup lokaciji da bismo izračunali cenu i ETA.");
        return;
      }

      setStatus("Učitavam GPS lokaciju...");
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const nextLocation = {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
        accuracy: current.coords.accuracy ?? undefined
      };
      setLocation(nextLocation);
      const response = await fetch(`${API_URL}/api/v1/quotes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(createRequestPayload(category, nextLocation))
      });
      if (!response.ok) throw new Error(`Server je odbio upit (HTTP ${response.status}).`);
      setQuote(await response.json());
      setStatus("Cena je potvrđena — možeš poslati zahtev.");
    } catch (error) {
      setStatus(error instanceof Error ? `Neuspešno: ${error.message}` : "Neuspešno učitavanje lokacije ili cene.");
    } finally {
      setLoadingLocation(false);
    }
  }

  async function sendRequest() {
    if (!location || !quote) {
      setStatus("Prvo izračunaj cenu i prikaži ETA.");
      return;
    }
    setStatus("Tražim najbližeg pomagača...");
    try {
      const response = await fetch(`${API_URL}/api/v1/requests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(createRequestPayload(category, location))
      });
      if (!response.ok) throw new Error(`Server je odbio zahtev (HTTP ${response.status}).`);
      const data = await response.json();
      setRequestId(data.id);
      setStatus(`Zahtev poslat · ${data.status}`);
    } catch (error) {
      setStatus(error instanceof Error ? `Zahtev nije poslat: ${error.message}` : "Zahtev nije poslat.");
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <Text style={styles.brand}>PomoćNaPutu</Text>
      <Text style={styles.title}>Pomoć na putu za 20 minuta.</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Vrsta kvara</Text>
        <TextInput
          value={category}
          onChangeText={(value) => {
            setCategory(value);
            setQuote(null);
          }}
          style={styles.input}
        />
        <TouchableOpacity style={styles.secondaryButton} onPress={calculateQuote} disabled={loadingLocation}>
          <Text style={styles.secondaryButtonText}>{loadingLocation ? "Učitavam..." : "Prikaži cenu i ETA"}</Text>
        </TouchableOpacity>
        {quote && (
          <View style={styles.quote}>
            <View><Text style={styles.quoteValue}>{quote.amount.toLocaleString("sr-RS")} RSD</Text><Text style={styles.quoteLabel}>Fiksna cena</Text></View>
            <View><Text style={styles.quoteValue}>{quote.etaMinutes} min</Text><Text style={styles.quoteLabel}>Procena dolaska</Text></View>
          </View>
        )}
        <TouchableOpacity style={styles.button} onPress={sendRequest} disabled={!quote}>
          <Text style={styles.buttonText}>Pošalji upit pomagačima</Text>
        </TouchableOpacity>
        <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text>
        {requestId && <Text style={styles.requestId}>Zahtev {requestId.slice(0, 8)}</Text>}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f4f7fb", padding: 24 },
  brand: { color: "#ff5a1f", fontWeight: "800", marginTop: 24, marginBottom: 20 },
  title: { fontSize: 42, lineHeight: 48, letterSpacing: -2, fontWeight: "800", marginBottom: 32 },
  card: { backgroundColor: "white", borderRadius: 24, padding: 20 },
  label: { fontWeight: "700", marginBottom: 8 },
  input: { borderWidth: 1, borderColor: "#dbe1ea", borderRadius: 12, minHeight: 52, paddingHorizontal: 14 },
  secondaryButton: { backgroundColor: "#edf2f9", borderRadius: 12, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 16 },
  secondaryButtonText: { color: "#172033", fontWeight: "800" },
  quote: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#f7f9fc", borderRadius: 14, padding: 16, marginTop: 16 },
  quoteValue: { fontSize: 20, fontWeight: "800" },
  quoteLabel: { color: "#737b8c", fontSize: 12, marginTop: 4 },
  button: { backgroundColor: "#ff5a1f", borderRadius: 12, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 16 },
  buttonText: { color: "white", fontWeight: "800" },
  status: { marginTop: 16, color: "#596176", textAlign: "center" },
  requestId: { marginTop: 8, color: "#737b8c", textAlign: "center", fontSize: 12 }
});
