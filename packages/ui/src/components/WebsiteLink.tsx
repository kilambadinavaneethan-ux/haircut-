import React from 'react';
import { Alert, Linking } from 'react-native';
import { getTrimlyEnvValidation, productionDashboardUrl, WEBSITE_LINKS } from '@quickcut/shared';
import { Button } from './Button';

async function openPage(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Could not open your browser', 'Open this address in your browser: ' + url);
  }
}

export function openWebsite(page: keyof typeof WEBSITE_LINKS) {
  return openPage(WEBSITE_LINKS[page]);
}

export function WebsiteLink({
  page,
  label
}: {
  page: keyof typeof WEBSITE_LINKS | 'owner' | 'admin';
  label: string;
}) {
  const dashboard = page === 'owner' || page === 'admin';
  const url = dashboard
    ? productionDashboardUrl(page, getTrimlyEnvValidation().config)
    : WEBSITE_LINKS[page];
  if (!url) return null;
  return (
    <Button
      variant="outline"
      iconRight="open-outline"
      label={label}
      accessibilityLabel={label + ', opens in browser'}
      fullWidth
      onPress={() => void openPage(url)}
    />
  );
}
