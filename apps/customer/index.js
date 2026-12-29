import { registerRootComponent } from 'expo';
import * as SplashScreen from 'expo-splash-screen';
import React from 'react';
import { View } from 'react-native';
import App from './App';

// Only the standalone Customer entry owns the native splash. The multi-app
// launcher already has a visible window by the time it imports Customer.
void SplashScreen.preventAutoHideAsync().catch(() => {});

function CustomerRoot() {
  const shown = React.useRef(false);
  return (
    <View
      style={{ flex: 1, backgroundColor: '#3D2118' }}
      onLayout={() => {
        if (shown.current) return;
        shown.current = true;
        SplashScreen.hide();
      }}
    >
      <App />
    </View>
  );
}

registerRootComponent(CustomerRoot);
