import {Alert} from 'react-native';
import i18n from '@/i18n';

export const makeLoading = (setLoading: (v: boolean) => void, exec: () => Promise<void>) => {
  setLoading(true);
  setTimeout(async () => {
    try {
      await exec();
    } catch {
      Alert.alert(i18n.t('operation_unconfirmed'), i18n.t('operation_check_card'));
    } finally {
      setLoading(false);
    }
  }, 100);
};
