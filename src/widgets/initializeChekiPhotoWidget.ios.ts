import type { ChekiWidgetGroupRepository } from '../repositories/ChekiWidgetGroupRepository';
import { ChekiPhotoWidget } from './ChekiPhotoWidget';
import { createChekiPhotoWidgetTimeline } from './chekiPhotoWidgetTimeline';
import { prepareChekiPhotoWidget } from './prepareChekiPhotoWidget';

export async function initializeChekiPhotoWidget(repository: ChekiWidgetGroupRepository): Promise<void> {
  const { groups, presentations, now } = await prepareChekiPhotoWidget(repository);
  ChekiPhotoWidget.setConfigurationParameterEnum('slot', groups.map((group) => ({ name: group.name, value: group.id })));
  ChekiPhotoWidget.updateTimeline(createChekiPhotoWidgetTimeline(presentations, now.getTime()));
}
