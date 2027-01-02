import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ListRenderItemInfo,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../../components/Screen/Screen';
import { PreInspectionStackParamsList } from '../../../routes/PreInspectionRoutes';
import { RegeneratorProps } from '../../../types/regenerator';
import {
  REGENERATORS_PAGE_SIZE,
  getRegeneratorById,
  getRegeneratorsPage,
  getRegeneratorsTotal,
} from '../../../services/regenerator/getRegenerators';
import { getCoordinates } from '../../../services/regenerator/getCoordinates';
import { RegeneratorItem } from './components/RegeneratorItem';
import { Icon } from '../../../components/Icon/Icon';
import { AppButton } from '../../../components/ui/AppButton';
import colors from '../../../theme/colors';

function normalize(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

type ScreenProps = NativeStackScreenProps<
  PreInspectionStackParamsList,
  'RegeneratorsListScreen'
>;
export function RegeneratorsListScreen({ navigation }: ScreenProps) {
  const { t } = useTranslation();
  const [regenerators, setRegenerators] = useState<RegeneratorProps[]>([]);
  const [total, setTotal] = useState(0);
  const [nextId, setNextId] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState('');
  const [searched, setSearched] = useState<RegeneratorProps | null>(null);
  const [openingAddress, setOpeningAddress] = useState<string>();
  const busy = useRef(false);
  const hasMore = nextId <= total;

  useEffect(() => {
    loadFirstPage();
  }, []);

  // pages are read in id order, oldest first, REGENERATORS_PAGE_SIZE at a time
  async function loadFirstPage() {
    setLoading(true);
    setError(false);
    try {
      const count = await getRegeneratorsTotal();
      const page = await getRegeneratorsPage(1, count);
      setTotal(count);
      setRegenerators(page);
      setNextId(1 + REGENERATORS_PAGE_SIZE);
    } catch (e) {
      console.warn(e);
      setError(true);
    }
    setLoading(false);
  }

  async function loadMore() {
    if (busy.current || !hasMore || loading) return;
    busy.current = true;
    setLoadingMore(true);
    try {
      const page = await getRegeneratorsPage(nextId, total);
      setRegenerators(current => [...current, ...page]);
      setNextId(nextId + REGENERATORS_PAGE_SIZE);
    } catch (e) {
      console.warn(e);
    }
    setLoadingMore(false);
    busy.current = false;
  }

  const filtered = useMemo(() => {
    const query = normalize(search.trim());
    if (!query) return regenerators;

    return regenerators.filter(
      regenerator =>
        normalize(regenerator.name).includes(query) ||
        regenerator.regeneratorWallet.toLowerCase().includes(query) ||
        String(regenerator.id) === query.replace('#', ''),
    );
  }, [regenerators, search]);

  // an id that is not loaded yet is read straight from the contract
  const searchedId = Number(search.trim().replace('#', ''));
  const idNotLoaded =
    Number.isInteger(searchedId) &&
    searchedId > 0 &&
    searchedId <= total &&
    !regenerators.some(r => r.id === searchedId);

  useEffect(() => {
    setSearched(null);
    if (!idNotLoaded) return;
    let alive = true;
    getRegeneratorById(searchedId)
      .then(r => alive && setSearched(r))
      .catch(e => console.warn(e));
    return () => {
      alive = false;
    };
  }, [searchedId, idNotLoaded]);

  const data = searched && idNotLoaded ? [searched] : filtered;

  async function handleSelect(regenerator: RegeneratorProps) {
    if (openingAddress) return;
    setOpeningAddress(regenerator.regeneratorWallet);
    try {
      const coords = await getCoordinates(regenerator.regeneratorWallet);
      navigation.navigate('AreaPreviewScreen', { regenerator, coords });
    } catch (e) {
      console.warn(e);
      Alert.alert(t('atention'), t('regeneratorsList.errorLoadingArea'));
    }
    setOpeningAddress(undefined);
  }

  function renderItem({ item }: ListRenderItemInfo<RegeneratorProps>) {
    return (
      <RegeneratorItem
        regenerator={item}
        onPress={() => handleSelect(item)}
        loading={openingAddress === item.regeneratorWallet}
      />
    );
  }

  return (
    <Screen screenTitle={t('regeneratorsList.title')} showBackButton>
      <View className="flex-row items-center h-12 rounded-2xl bg-surface border border-line px-4 mt-1">
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('regeneratorsList.searchPlaceholder')}
          placeholderTextColor="#9CA3AF"
          className="flex-1 ml-2 text-ink text-base"
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>

      {loading ? (
        <View className="mt-20 items-center">
          <ActivityIndicator size="large" color={colors.brand} />
          <Text className="text-muted mt-3">
            {t('regeneratorsList.loading')}
          </Text>
        </View>
      ) : error ? (
        <View className="mt-20 items-center">
          <Text className="text-ink text-center">
            {t('regeneratorsList.errorLoading')}
          </Text>
          <AppButton
            title={t('regeneratorsList.tryAgain')}
            variant="secondary"
            onPress={loadFirstPage}
            className="mt-5"
          />
        </View>
      ) : (
        <FlatList
          data={data}
          keyExtractor={item => item.regeneratorWallet}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 160 }}
          onEndReached={search.trim() ? undefined : loadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            regenerators.length > 0 ? (
              <View className="items-center py-4">
                {loadingMore ? (
                  <ActivityIndicator color={colors.brand} />
                ) : hasMore ? (
                  <AppButton
                    title={t('regeneratorsList.loadMore')}
                    variant="ghost"
                    compact
                    onPress={loadMore}
                  />
                ) : null}
                <Text className="text-xs text-muted mt-2">
                  {t('regeneratorsList.loadedRange', {
                    last: Math.min(nextId - 1, total),
                    total,
                  })}
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <Text className="text-muted text-center mt-10">
              {t('regeneratorsList.empty')}
            </Text>
          }
        />
      )}
    </Screen>
  );
}
