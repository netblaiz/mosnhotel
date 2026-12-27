import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Animated,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import * as Linking from 'expo-linking';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Fraunces_500Medium } from '@expo-google-fonts/fraunces';
import { WorkSans_400Regular, WorkSans_500Medium } from '@expo-google-fonts/work-sans';
import { IBMPlexMono_400Regular } from '@expo-google-fonts/ibm-plex-mono';

import { colors, fonts } from './src/theme';
import { ApiClientError, fetchMyStay, requestQr, StayInfo } from './src/api';
import { TicketCard } from './src/components/TicketCard';
import { StatusBadge } from './src/components/StatusBadge';
import { QrPanel } from './src/components/QrPanel';

type QrState = { qrImage: string; expiresAt: string } | null;

function extractToken(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = Linking.parse(url);
    const token = parsed.queryParams?.token;
    return typeof token === 'string' ? token : null;
  } catch {
    return null;
  }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Fraunces_500Medium,
    WorkSans_400Regular,
    WorkSans_500Medium,
    IBMPlexMono_400Regular,
  });

  const [token, setToken] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');

  const [stay, setStay] = useState<StayInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(false);

  const [checkInQr, setCheckInQr] = useState<QrState>(null);
  const [exitQr, setExitQr] = useState<QrState>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);

  const [justCheckedIn, setJustCheckedIn] = useState(false);
  const prevStatus = useRef<StayInfo['status'] | null>(null);
  const stampScale = useRef(new Animated.Value(0.6)).current;

  // Deep link handling: app opened cold via a link, or brought to foreground via one.
  useEffect(() => {
    Linking.getInitialURL().then((url) => {
      const t = extractToken(url);
      if (t) setToken(t);
    });
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const t = extractToken(url);
      if (t) setToken(t);
    });
    return () => subscription.remove();
  }, []);

  const loadStay = useCallback(async () => {
    if (!token) return;
    try {
      const data = await fetchMyStay(token);
      if (
        (prevStatus.current === 'CONFIRMED' || prevStatus.current === 'PENDING') &&
        data.status === 'CHECKED_IN'
      ) {
        setJustCheckedIn(true);
        setCheckInQr(null);
      }
      prevStatus.current = data.status;
      setStay(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiClientError ? err.message : 'Unable to load your stay right now.');
    } finally {
      setInitialLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    setInitialLoading(true);
    void loadStay();
    const interval = setInterval(() => void loadStay(), 20_000);
    return () => clearInterval(interval);
  }, [token, loadStay]);

  useEffect(() => {
    if (justCheckedIn) {
      stampScale.setValue(0.6);
      Animated.spring(stampScale, {
        toValue: 1,
        friction: 5,
        tension: 80,
        useNativeDriver: true,
      }).start();
    }
  }, [justCheckedIn, stampScale]);

  async function handleGetCheckInQr() {
    if (!token) return;
    setQrLoading(true);
    setQrError(null);
    try {
      setCheckInQr(await requestQr(token, 'CHECK_IN'));
    } catch (err) {
      setQrError(err instanceof ApiClientError ? err.message : 'Could not get your code. Try again.');
    } finally {
      setQrLoading(false);
    }
  }

  async function handleGetExitQr() {
    if (!token) return;
    setQrLoading(true);
    setQrError(null);
    try {
      setExitQr(await requestQr(token, 'SECURITY_EXIT'));
    } catch (err) {
      setQrError(err instanceof ApiClientError ? err.message : 'Could not get your code. Try again.');
    } finally {
      setQrLoading(false);
    }
  }

  async function handlePasteLink() {
    const clip = await Clipboard.getStringAsync();
    const t = extractToken(clip) ?? (clip.length > 20 ? clip.trim() : null);
    if (t) setManualInput(t);
  }

  if (!fontsLoaded) {
    return <View style={styles.root} />;
  }

  if (!token) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.centerFlex}>
          <View style={styles.manualCard}>
            <Text style={styles.manualHeading}>Enter your stay link</Text>
            <Text style={styles.manualBody}>
              Open the link from your booking confirmation email or text on this device, or paste the code below.
            </Text>
            <TextInput
              value={manualInput}
              onChangeText={setManualInput}
              placeholder="Paste your access token"
              placeholderTextColor={colors.parchmentFaded50}
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.manualButtonRow}>
              <TouchableOpacity onPress={handlePasteLink} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Paste from clipboard</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => manualInput.trim() && setToken(manualInput.trim())}
                style={styles.primaryButton}
                disabled={!manualInput.trim()}
              >
                <Text style={styles.primaryButtonText}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  if (initialLoading) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <View style={styles.centerFlex}>
          <Text style={styles.loadingText}>Loading your stay…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (loadError || !stay) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <View style={styles.centerFlex}>
          <View style={styles.manualCard}>
            <Text style={styles.manualHeading}>This link isn&apos;t working</Text>
            <Text style={styles.manualBody}>{loadError ?? 'The link may have expired. Ask the front desk to send you a new one.'}</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <TicketCard
          top={
            <TopSection
              stay={stay}
              checkInQr={checkInQr}
              exitQr={exitQr}
              qrLoading={qrLoading}
              qrError={qrError}
              justCheckedIn={justCheckedIn}
              stampScale={stampScale}
              onGetCheckInQr={handleGetCheckInQr}
              onGetExitQr={handleGetExitQr}
            />
          }
          bottom={<BottomSection stay={stay} />}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

interface TopSectionProps {
  stay: StayInfo;
  checkInQr: QrState;
  exitQr: QrState;
  qrLoading: boolean;
  qrError: string | null;
  justCheckedIn: boolean;
  stampScale: Animated.Value;
  onGetCheckInQr: () => void;
  onGetExitQr: () => void;
}

function TopSection({ stay, checkInQr, exitQr, qrLoading, qrError, justCheckedIn, stampScale, onGetCheckInQr, onGetExitQr }: TopSectionProps) {
  const firstName = stay.guestFirstName;

  if (stay.status === 'CANCELLED' || stay.status === 'NO_SHOW') {
    return (
      <View style={styles.center}>
        <Text style={styles.eyebrow}>{stay.propertyName}</Text>
        <Text style={styles.heading}>This reservation isn&apos;t active</Text>
        <Text style={styles.subtext}>Contact the front desk if this doesn&apos;t look right.</Text>
      </View>
    );
  }

  if (stay.status === 'CHECKED_OUT') {
    return (
      <View style={styles.center}>
        <Text style={styles.eyebrow}>{stay.propertyName}</Text>
        <Text style={styles.heading}>Safe travels, {firstName}</Text>
        {exitQr ? (
          <View style={{ marginTop: 20 }}>
            <QrPanel qrImage={exitQr.qrImage} expiresAt={exitQr.expiresAt} onRefresh={onGetExitQr} refreshing={qrLoading} />
          </View>
        ) : (
          <>
            <Text style={styles.subtext}>Show your exit code at security on your way out.</Text>
            <TouchableOpacity onPress={onGetExitQr} disabled={qrLoading} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>{qrLoading ? 'Getting your code…' : 'Show my exit code'}</Text>
            </TouchableOpacity>
          </>
        )}
        {qrError && <Text style={styles.errorText}>{qrError}</Text>}
      </View>
    );
  }

  if (stay.status === 'CHECKED_IN') {
    return (
      <View style={styles.center}>
        <Text style={styles.eyebrow}>{stay.propertyName}</Text>
        <Animated.View style={[styles.checkCircle, justCheckedIn && { transform: [{ scale: stampScale }] }]}>
          <Text style={styles.checkMark}>✓</Text>
        </Animated.View>
        <Text style={styles.heading}>You&apos;re checked in, {firstName}</Text>
        <Text style={styles.subtext}>Enjoy your stay in the {stay.roomTypeName}.</Text>
        <View style={{ marginTop: 12 }}>
          <StatusBadge label="Checked in" tone="forest" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.center}>
      <Text style={styles.eyebrow}>{stay.propertyName}</Text>
      <Text style={styles.heading}>Welcome, {firstName}</Text>
      {checkInQr ? (
        <View style={{ marginTop: 20 }}>
          <QrPanel qrImage={checkInQr.qrImage} expiresAt={checkInQr.expiresAt} onRefresh={onGetCheckInQr} refreshing={qrLoading} />
        </View>
      ) : (
        <>
          <Text style={styles.subtext}>Ready when you arrive — get your room key here.</Text>
          <TouchableOpacity onPress={onGetCheckInQr} disabled={qrLoading} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>{qrLoading ? 'Getting your code…' : 'Show my room key'}</Text>
          </TouchableOpacity>
        </>
      )}
      {qrError && <Text style={styles.errorText}>{qrError}</Text>}
    </View>
  );
}

function BottomSection({ stay }: { stay: StayInfo }) {
  return (
    <View>
      {stay.groupName && (
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Group</Text>
          <Text style={styles.detailValue}>{stay.groupName}</Text>
        </View>
      )}
      <View style={styles.detailRowSplit}>
        <View>
          <Text style={styles.detailLabel}>Check-in</Text>
          <Text style={styles.detailValue}>{formatDate(stay.checkInDate)}</Text>
        </View>
        <View>
          <Text style={styles.detailLabel}>Check-out</Text>
          <Text style={styles.detailValue}>{formatDate(stay.checkOutDate)}</Text>
        </View>
      </View>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>Room</Text>
        <Text style={styles.detailValue}>{stay.roomTypeName}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  centerFlex: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  scrollContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  center: { alignItems: 'center' },
  loadingText: { fontFamily: fonts.mono, fontSize: 13, color: colors.parchmentFaded50 },
  eyebrow: { fontFamily: fonts.mono, fontSize: 11, color: colors.inkFaded40, textAlign: 'center' },
  heading: {
    fontFamily: fonts.display,
    fontSize: 24,
    color: colors.ink,
    textAlign: 'center',
    marginTop: 8,
  },
  subtext: { fontFamily: fonts.body, fontSize: 14, color: colors.inkFaded60, textAlign: 'center', marginTop: 8, maxWidth: 260 },
  errorText: { fontFamily: fonts.body, fontSize: 12, color: colors.rust, marginTop: 10, textAlign: 'center' },
  primaryButton: {
    marginTop: 20,
    backgroundColor: colors.brass,
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 999,
  },
  primaryButtonText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink },
  secondaryButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  secondaryButtonText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.parchment },
  checkCircle: {
    marginTop: 12,
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { color: colors.forest, fontSize: 26, fontFamily: fonts.bodyMedium },
  detailRow: { paddingVertical: 8 },
  detailRowSplit: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  detailLabel: { fontFamily: fonts.mono, fontSize: 10, color: colors.inkFaded40 },
  detailValue: { fontFamily: fonts.body, fontSize: 14, color: colors.ink, marginTop: 2 },
  manualCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.ink2,
    borderRadius: 18,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(242,234,217,0.08)',
  },
  manualHeading: { fontFamily: fonts.display, fontSize: 20, color: colors.parchment, textAlign: 'center' },
  manualBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.parchmentFaded60,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 19,
  },
  input: {
    marginTop: 18,
    backgroundColor: 'rgba(242,234,217,0.06)',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.parchment,
    fontFamily: fonts.mono,
    fontSize: 13,
    borderWidth: 1,
    borderColor: 'rgba(242,234,217,0.15)',
  },
  manualButtonRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
});