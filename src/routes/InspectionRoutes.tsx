import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import colors from '../theme/colors';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { TutorialScreen } from '../screens/inspection/TutorialScreen/TutorialScreen';
import { ReportScreen } from '../screens/inspection/ReportScreen/ReportScreen';
import { CollectionScreen } from '../screens/inspection/CollectionScreen/CollectionScreen';
import { AreaDBProps } from '../types/database';
import { SatelliteScreen } from '../screens/inspection/SatelliteScreen/SatelliteScreen';
import { useInspectionContext } from '../hooks/useInspectionContext';

export type InspectionStackParamsList = {
  CollectionScreen: undefined;
  SatelliteScreen: undefined;
  TutorialScreen: undefined;
  ReportScreen: {
    collectionMethod: string;
    area: AreaDBProps;
  };
};

const Stack = createNativeStackNavigator<InspectionStackParamsList>();

export function InspectionRoutes() {
  const { areaOpened } = useInspectionContext();
  const satellite = areaOpened?.collectionMethod === 'satellite';

  // The first screen depends on the method, so wait for the opened area.
  if (!areaOpened) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas">
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  return (
    <Stack.Navigator
      key={areaOpened.id}
      screenOptions={{ headerShown: false }}
      initialRouteName={satellite ? 'SatelliteScreen' : 'CollectionScreen'}
    >
      <Stack.Screen name="SatelliteScreen" component={SatelliteScreen} />
      <Stack.Screen name="CollectionScreen" component={CollectionScreen} />
      <Stack.Screen
        name="TutorialScreen"
        component={TutorialScreen}
        options={{ presentation: 'fullScreenModal' }}
      />
      <Stack.Screen name="ReportScreen" component={ReportScreen} />
    </Stack.Navigator>
  );
}
