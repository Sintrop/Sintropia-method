import React from 'react';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {Routes} from './src/routes';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {MainContextProvider} from './src/contexts/MainContext';
import {InspectionContextProvider} from './src/contexts/InspectionContext';
import './src/lang/i18n';
import 'react-native-get-random-values';
import 'text-encoding';
import { Buffer } from 'buffer';

// jpeg-js encodes the report images with Buffer
(global as any).Buffer = (global as any).Buffer ?? Buffer;

export default function App(): React.JSX.Element {
  return (
    <GestureHandlerRootView>
      <SafeAreaProvider>
        <MainContextProvider>
          <InspectionContextProvider>
            <Routes />
          </InspectionContextProvider>
        </MainContextProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
