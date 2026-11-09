import { requireNativeModule } from 'expo';
import { createURL } from 'expo-linking';
import type { ChekiWidgetGroupRepository } from '../repositories/ChekiWidgetGroupRepository';
import { prepareChekiPhotoWidget } from './prepareChekiPhotoWidget';

const nativeWidget = requireNativeModule<{ update(payload: string): Promise<void> }>('ChekiWidget');

export async function initializeChekiPhotoWidget(repository: ChekiWidgetGroupRepository): Promise<void> {
  const { groups, presentations, now } = await prepareChekiPhotoWidget(repository);
  await nativeWidget.update(JSON.stringify({
    scheme: createURL('/cheki').split(':')[0],
    groups: groups.map((group, index) => ({
      ...presentations[index],
      id: group.id,
      slot: group.slot,
      name: group.name,
      anchor: group.rotationAnchorAt ? Date.parse(group.rotationAnchorAt) : now.getTime(),
    })),
  }));
}
