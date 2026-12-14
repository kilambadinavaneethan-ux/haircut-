import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type SalonType } from '@quickcut/shared';
import { AppText, Button, Card, Input, Screen, useTheme } from '@quickcut/ui';
import { LatLngPoint, LocationPicker } from '../../components/LocationPicker';
import { SalonTypeSelector } from '../../components/SalonTypeSelector';
import { ShopHoursPicker } from '../../components/ShopHoursPicker';
import { validateAndFormatTimeHHMMSS } from '../../utils/stats';

interface FirstShopScreenProps {
  ownerName: string;
  onBack?: () => void;
  onSignOut: () => void;
  onCreateShop: (values: {
    name: string;
    salon_type?: SalonType | null;
    address: string;
    phone: string | null;
    opening_time: string;
    closing_time: string;
    latitude: number | null;
    longitude: number | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function FirstShopScreen({
  ownerName,
  onBack,
  onSignOut,
  onCreateShop
}: FirstShopScreenProps) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [salonType, setSalonType] = useState<SalonType | null>(null);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [location, setLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);
  const [creating, setCreating] = useState(false);

  const handleSubmit = async () => {
    if (!salonType) {
      Alert.alert(
        'Select Salon Type',
        "Please choose Men's Salon, Women's Salon, or Unisex Salon."
      );
      return;
    }
    if (!name.trim() || !address.trim()) {
      Alert.alert('Required Fields', 'Please provide both salon name and address.');
      return;
    }

    const formattedOpen = validateAndFormatTimeHHMMSS(openingTime);
    if (!formattedOpen) {
      Alert.alert(
        'Invalid Opening Time',
        'Enter opening time as HH:MM or h:mm AM/PM (e.g. 09:00).'
      );
      return;
    }

    const formattedClose = validateAndFormatTimeHHMMSS(closingTime);
    if (!formattedClose) {
      Alert.alert(
        'Invalid Closing Time',
        'Enter closing time as HH:MM or h:mm AM/PM (e.g. 21:00).'
      );
      return;
    }

    setCreating(true);
    const res = await onCreateShop({
      name: name.trim(),
      salon_type: salonType,
      address: address.trim(),
      phone: phone.trim() || null,
      opening_time: formattedOpen,
      closing_time: formattedClose,
      latitude: showLocationPicker && location ? location.latitude : null,
      longitude: showLocationPicker && location ? location.longitude : null
    });
    setCreating(false);

    if (!res.ok) {
      Alert.alert('Error', res.error || 'Could not register shop.');
    }
  };

  return (
    <Screen scroll paddingHorizontal={theme.spacing.lg} paddingTop={theme.spacing.md}>
      <View style={styles.topBar}>
        {onBack ? (
          <Button label="Apps" variant="ghost" size="sm" icon="arrow-back" onPress={onBack} />
        ) : (
          <View />
        )}
        <AppText variant="subheading" weight="800">
          QuickCut Owner
        </AppText>
        <Button label="Sign Out" variant="ghost" size="sm" onPress={onSignOut} />
      </View>

      <Card style={styles.card}>
        <View
          style={[
            styles.iconCircle,
            { backgroundColor: theme.colors.ink, borderColor: theme.colors.accent }
          ]}
        >
          <Ionicons name="storefront-outline" size={28} color={theme.colors.accent} />
        </View>

        <AppText variant="title" weight="800" align="center">
          Welcome, {ownerName}!
        </AppText>
        <AppText variant="body" color="secondary" align="center">
          Register your salon below to open your live queue, appointments, staff roster, and
          analytics.
        </AppText>

        <View style={styles.formGap}>
          <SalonTypeSelector value={salonType} onChange={setSalonType} disabled={creating} />

          <Input
            label="Salon Name *"
            placeholder="e.g. Royal Cuts Lounge"
            value={name}
            onChangeText={setName}
            editable={!creating}
          />
          <Input
            label="Shop Address *"
            placeholder="e.g. 15 CMH Road, Bengaluru"
            value={address}
            onChangeText={setAddress}
            editable={!creating}
          />
          <Input
            label="Shop Phone (Optional)"
            placeholder="+91 98765 43210"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            editable={!creating}
          />

          <ShopHoursPicker
            openingTime={openingTime}
            closingTime={closingTime}
            onChangeOpeningTime={setOpeningTime}
            onChangeClosingTime={setClosingTime}
            disabled={creating}
          />

          <View style={styles.locHeader}>
            <AppText variant="micro" color="muted" weight="700">
              SHOP MAP PIN (OPTIONAL)
            </AppText>
            {!showLocationPicker ? (
              <Button
                label="Set on map"
                variant="ghost"
                size="sm"
                onPress={() => setShowLocationPicker(true)}
              />
            ) : null}
          </View>

          {showLocationPicker ? (
            <LocationPicker
              value={location}
              onChange={setLocation}
              allowSkip
              onSkip={() => {
                setLocation(null);
                setShowLocationPicker(false);
              }}
              mapHeight={170}
            />
          ) : null}

          <Button
            label="Register My Barbershop"
            variant="primary"
            size="lg"
            loading={creating}
            fullWidth
            onPress={handleSubmit}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16
  },
  card: {
    alignItems: 'center',
    gap: 10,
    padding: 18
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  formGap: {
    width: '100%',
    gap: 12,
    marginTop: 8
  },
  locHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  }
});
