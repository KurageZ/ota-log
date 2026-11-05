import { SQLiteDatabase } from 'expo-sqlite';
import {
  ChekiImageSide,
  ChekiItem,
  ChekiItemImage,
  ChekiRecord,
} from '../types/models';
import {
  DEFAULT_CHEKI_SPEC,
  isChekiSpec,
  type ChekiSpec,
} from '../domain/chekiSpec';
import { generateId } from '../utils/uuid';
import { isValidISODate, toISODateTime } from '../utils/date';
import { RepositoryChangeEmitter } from './RepositoryChangeEmitter';

export interface CreateChekiRecordInput {
  event_id?: string | null;
  artist_id?: string | null;
  date?: string | null;
  quantity: number;
  unit_price?: number;
  spec?: ChekiSpec;
  notes?: string | null;
}

export type UpdateChekiRecordInput = Partial<Omit<CreateChekiRecordInput, 'unit_price'>>;

export interface AddChekiItemInput {
  frontUri?: string;
  backUri?: string;
  unitPrice?: number;
  spec?: ChekiSpec;
  notes?: string | null;
}

export interface CreateChekiRecordWithItemsInput extends CreateChekiRecordInput {
  items?: AddChekiItemInput[];
}

export interface ChekiRecordItemChanges {
  add?: AddChekiItemInput[];
  removeItemIds?: string[];
  existingUnitPrice?: number;
  defaultUnitPrice?: number;
  defaultSpec?: ChekiSpec;
}

export interface UpdateChekiItemInput {
  unitPrice?: number;
  spec?: ChekiSpec;
  notes?: string | null;
}

export type ChekiBatchRecordPatch = Pick<UpdateChekiRecordInput, 'artist_id' | 'event_id' | 'date'>;

export type ChekiBatchPatch = UpdateChekiItemInput & {
  isFavorite?: boolean;
  record?: ChekiBatchRecordPatch;
  tags?: { ids: string[]; action: 'add' | 'remove' };
};

/** Shared by the save preview and transaction; include imageless items in records. */
export function planChekiBatchRecordUpdates(
  records: ChekiRecordWithItems[],
  selectedIds: string[],
  patch: ChekiBatchRecordPatch = {},
) {
  const selected = new Set(selectedIds);
  return records.flatMap((record) => {
    const items = record.items.filter((item) => selected.has(item.id));
    const changed = (['artist_id', 'event_id', 'date'] as const)
      .some((key) => patch[key] !== undefined && patch[key] !== record[key]);
    return items.length && changed ? [{ record, items, split: items.length < record.quantity }] : [];
  });
}

export interface UpdateChekiItemWithImagesInput extends UpdateChekiItemInput {
  tagIds?: string[];
  isFavorite?: boolean;
  images?: Partial<Record<ChekiImageSide, string | null>>;
}

export interface ChekiItemWithImages extends ChekiItem {
  images: ChekiItemImage[];
}

export interface ChekiRecordWithItems extends ChekiRecord {
  items: ChekiItemWithImages[];
}

export interface ChekiRecordFilter {
  tagIds?: string[];
  artistId?: string;
  artistIds?: string[];
  eventId?: string;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  year?: number;
  month?: number;
  imageStatus?: 'none' | 'partial' | 'complete';
  hasLinkedEvent?: boolean;
  hasNotes?: boolean;
  hasBackImage?: boolean;
}

export interface ChekiItemFilter {
  tagIds?: string[];
  artistIds?: string[];
  eventId?: string;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  specs?: ChekiSpec[];
  hasLinkedEvent?: boolean;
  hasNotes?: boolean;
  isFavorite?: boolean;
  hasBackImage?: boolean;
}

export interface ChekiBrowseItem extends ChekiItemWithImages {
  record: ChekiRecord;
}

export interface ChekiStatistics {
  quantity: number;
  totalPrice: number;
  archivedItems: number;
  images: number;
  favorites: number;
}

function assertQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('Cheki record quantity must be an integer greater than or equal to 1');
  }
}

function assertUnitPrice(unitPrice: number | undefined): void {
  if (
    unitPrice != null
    && (!Number.isInteger(unitPrice) || !Number.isFinite(unitPrice) || unitPrice < 0)
  ) {
    throw new Error('Cheki item unit_price must be a non-negative integer');
  }
}

function assertSpec(spec: ChekiSpec | undefined): void {
  if (spec != null && !isChekiSpec(spec)) {
    throw new Error('Cheki item spec is invalid');
  }
}

export class ChekiRecordRepository {
  private readonly changes = new RepositoryChangeEmitter();
  readonly subscribeToChanges = this.changes.subscribe;

  constructor(
    private readonly db: SQLiteDatabase,
    private readonly createId: () => string = generateId,
  ) {}

  async createRecord(input: CreateChekiRecordInput): Promise<ChekiRecord> {
    return this.createRecordWithItems(input);
  }

  async createRecordWithItems(
    input: CreateChekiRecordWithItemsInput,
  ): Promise<ChekiRecordWithItems> {
    let created: ChekiRecordWithItems | null = null;
    await this.db.withTransactionAsync(async () => {
      created = await this.insertRecordWithItems(input);
    });
    if (!created) throw new Error('Failed to create cheki record');
    this.changes.notify();
    return created;
  }

  async createRecords(inputs: CreateChekiRecordInput[]): Promise<ChekiRecordWithItems[]> {
    const created: ChekiRecordWithItems[] = [];
    await this.db.withTransactionAsync(async () => {
      for (const input of inputs) {
        created.push(await this.insertRecordWithItems(input));
      }
    });
    this.changes.notify();
    return created;
  }

  private async insertRecordWithItems(
    input: CreateChekiRecordWithItemsInput,
  ): Promise<ChekiRecordWithItems> {
    const items = input.items ?? [];
    if (items.length > input.quantity) {
      throw new Error('Cheki item count cannot exceed record quantity');
    }
    assertUnitPrice(input.unit_price);
    const record = await this.insertRecord(input);
    const createdItems: ChekiItemWithImages[] = [];
    for (let index = 0; index < input.quantity; index += 1) {
      const item = items[index] ?? {};
      createdItems.push(await this.insertItem(record.id, {
        ...item,
        unitPrice: item.unitPrice ?? input.unit_price ?? 0,
        spec: item.spec ?? input.spec ?? DEFAULT_CHEKI_SPEC,
      }));
    }
    return { ...record, items: createdItems };
  }

  private async insertRecord(input: CreateChekiRecordInput): Promise<ChekiRecord> {
    assertQuantity(input.quantity);
    const now = toISODateTime();
    const record: ChekiRecord = {
      id: this.createId(),
      event_id: input.event_id ?? null,
      artist_id: input.artist_id ?? null,
      date: input.date ?? null,
      quantity: input.quantity,
      notes: input.notes ?? null,
      created_at: now,
      updated_at: now,
    };
    await this.db.runAsync(
      `INSERT INTO cheki_records
         (id, event_id, artist_id, date, quantity, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.event_id,
        record.artist_id,
        record.date,
        record.quantity,
        record.notes,
        record.created_at,
        record.updated_at,
      ],
    );
    return record;
  }

  private async updateRecord(id: string, input: UpdateChekiRecordInput): Promise<void> {
    if ('quantity' in input) {
      if (input.quantity == null) {
        throw new Error('Cheki record quantity is required');
      }
      assertQuantity(input.quantity);
      const count = await this.db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM cheki_items WHERE record_id = ?',
        [id],
      );
      if (input.quantity < (count?.count ?? 0)) {
        throw new Error('Cheki quantity cannot be below the archived item count');
      }
    }
    const fields: string[] = [];
    const values: Array<string | number | null> = [];
    const mappings: Array<[keyof UpdateChekiRecordInput, string]> = [
      ['event_id', 'event_id'],
      ['artist_id', 'artist_id'],
      ['date', 'date'],
      ['quantity', 'quantity'],
      ['notes', 'notes'],
    ];
    for (const [key, column] of mappings) {
      if (key in input) {
        fields.push(`${column} = ?`);
        values.push(input[key] ?? null);
      }
    }
    if (fields.length === 0) return;
    fields.push('updated_at = ?');
    values.push(toISODateTime(), id);
    await this.db.runAsync(
      `UPDATE cheki_records SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async deleteRecord(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM cheki_records WHERE id = ?', [id]);
    this.changes.notify();
  }

  async addItem(recordId: string, input: AddChekiItemInput): Promise<ChekiItemWithImages> {
    let created: ChekiItemWithImages | null = null;
    await this.db.withTransactionAsync(async () => {
      assertUnitPrice(input.unitPrice);
      await this.db.runAsync(
        'UPDATE cheki_records SET quantity = quantity + 1, updated_at = ? WHERE id = ?',
        [toISODateTime(), recordId],
      );
      created = await this.insertItem(recordId, input);
    });
    if (!created) throw new Error('Failed to create cheki item');
    this.changes.notify();
    return created;
  }

  async updateRecordWithItemChanges(
    id: string,
    input: UpdateChekiRecordInput,
    changes: ChekiRecordItemChanges,
  ): Promise<void> {
    const itemsToPopulate = changes.add ?? [];
    const removeItemIds = [...new Set(changes.removeItemIds ?? [])];
    assertUnitPrice(changes.existingUnitPrice);
    assertUnitPrice(changes.defaultUnitPrice);
    await this.db.withTransactionAsync(async () => {
      const currentRecord = await this.db.getFirstAsync<ChekiRecord>(
        'SELECT * FROM cheki_records WHERE id = ?',
        [id],
      );
      if (!currentRecord) throw new Error('Cheki record not found');
      const targetQuantity = input.quantity ?? currentRecord.quantity;
      assertQuantity(targetQuantity);

      for (const itemId of removeItemIds) {
        const item = await this.db.getFirstAsync<{ id: string }>(
          'SELECT id FROM cheki_items WHERE id = ? AND record_id = ?',
          [itemId, id],
        );
        if (!item) throw new Error('Cheki item does not belong to the record');
        await this.db.runAsync(
          'DELETE FROM cheki_items WHERE id = ? AND record_id = ?',
          [itemId, id],
        );
      }

      let remainingItems = await this.findItems('i.record_id = ?', [id]);
      if (remainingItems.length > targetQuantity) {
        const removable = [...remainingItems]
          .reverse()
          .filter((item) => item.images.length === 0)
          .slice(0, remainingItems.length - targetQuantity);
        if (removable.length !== remainingItems.length - targetQuantity) {
          throw new Error('Cheki quantity cannot remove items that still have images');
        }
        for (const item of removable) {
          await this.db.runAsync('DELETE FROM cheki_items WHERE id = ?', [item.id]);
        }
        remainingItems = await this.findItems('i.record_id = ?', [id]);
      }

      await this.updateRecord(id, { ...input, quantity: targetQuantity });

      if (changes.existingUnitPrice != null) {
        await this.db.runAsync(
          'UPDATE cheki_items SET unit_price = ?, updated_at = ? WHERE record_id = ?',
          [changes.existingUnitPrice, toISODateTime(), id],
        );
      }

      while (remainingItems.length < targetQuantity) {
        remainingItems.push(await this.insertItem(id, {
          unitPrice: changes.defaultUnitPrice ?? 0,
          spec: changes.defaultSpec ?? DEFAULT_CHEKI_SPEC,
        }));
      }

      const emptyItems = remainingItems.filter((item) => item.images.length === 0);
      if (itemsToPopulate.length > emptyItems.length) {
        throw new Error('Cheki record has no remaining item capacity');
      }
      for (let index = 0; index < itemsToPopulate.length; index += 1) {
        const target = emptyItems[index];
        const item = itemsToPopulate[index];
        await this.updateItem(target.id, {
          unitPrice: item.unitPrice,
          spec: item.spec,
          notes: item.notes,
        });
        if (item.frontUri) await this.addOrReplaceItemImage(target.id, 'front', item.frontUri);
        if (item.backUri) await this.addOrReplaceItemImage(target.id, 'back', item.backUri);
      }
    });
    this.changes.notify();
  }

  async findLatestUnitPriceByArtistId(artistId: string): Promise<number | null> {
    const row = await this.db.getFirstAsync<{ unit_price: number }>(
      `SELECT i.unit_price
       FROM cheki_items i
       JOIN cheki_records r ON r.id = i.record_id
       WHERE r.artist_id = ?
       ORDER BY COALESCE(r.date, r.created_at) DESC, r.created_at DESC,
                i.sort_order DESC, i.id DESC
       LIMIT 1`,
      [artistId],
    );
    return row?.unit_price ?? null;
  }

  private async insertItem(
    recordId: string,
    input: AddChekiItemInput,
  ): Promise<ChekiItemWithImages> {
    assertUnitPrice(input.unitPrice);
    assertSpec(input.spec);
    const spec = input.spec ?? DEFAULT_CHEKI_SPEC;

    const record = await this.db.getFirstAsync<ChekiRecord>(
      'SELECT * FROM cheki_records WHERE id = ?',
      [recordId],
    );
    if (!record) throw new Error('Cheki record not found');
    const count = await this.db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM cheki_items WHERE record_id = ?',
      [recordId],
    );
    if ((count?.count ?? 0) >= record.quantity) {
      throw new Error('Cheki record has no remaining item capacity');
    }
    const nextOrder = await this.db.getFirstAsync<{ next_order: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM cheki_items WHERE record_id = ?',
      [recordId],
    );
    const now = toISODateTime();
    const item: ChekiItem = {
      id: this.createId(),
      record_id: recordId,
      sort_order: nextOrder?.next_order ?? 0,
      unit_price: input.unitPrice ?? 0,
      spec,
      is_favorite: 0,
      notes: input.notes ?? null,
      created_at: now,
      updated_at: now,
    };
    await this.db.runAsync(
      `INSERT INTO cheki_items
         (id, record_id, sort_order, unit_price, spec, is_favorite, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.record_id,
        item.sort_order,
        item.unit_price,
        item.spec,
        item.is_favorite,
        item.notes,
        item.created_at,
        item.updated_at,
      ],
    );
    const images: ChekiItemImage[] = [];
    for (const [side, uri] of [['front', input.frontUri], ['back', input.backUri]] as const) {
      if (!uri) continue;
      const image: ChekiItemImage = {
        id: this.createId(),
        item_id: item.id,
        side,
        photo_uri: uri,
        created_at: now,
        updated_at: now,
      };
      await this.db.runAsync(
        `INSERT INTO cheki_item_images
           (id, item_id, side, photo_uri, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [image.id, image.item_id, image.side, image.photo_uri, image.created_at, image.updated_at],
      );
      images.push(image);
    }
    return { ...item, images };
  }

  async updateItems(ids: string[], input: ChekiBatchPatch): Promise<void> {
    if (input.record?.date != null && !isValidISODate(input.record.date)) {
      throw new Error('Cheki date must be a valid YYYY-MM-DD date');
    }
    await this.db.withTransactionAsync(async () => {
      if (input.record) {
        const records = new Map<string, ChekiRecordWithItems>();
        for (const id of new Set(ids)) {
          const item = await this.db.getFirstAsync<{ record_id: string }>(
            'SELECT record_id FROM cheki_items WHERE id = ?', [id]);
          if (!item) throw new Error('Cheki item not found');
          if (!records.has(item.record_id)) {
            records.set(item.record_id, (await this.findRecordById(item.record_id))!);
          }
        }
        const plan = planChekiBatchRecordUpdates([...records.values()], ids, input.record);
        for (const { record, items, split } of plan) {
          if (!split) {
            await this.updateRecord(record.id, input.record);
            continue;
          }
          const newId = this.createId();
          const now = toISODateTime();
          const next = { ...record, ...input.record };
          await this.db.runAsync(
            `INSERT INTO cheki_records (id, event_id, artist_id, date, quantity, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [newId, next.event_id, next.artist_id, next.date, items.length, record.notes, record.created_at, now]);
          // Move stable item IDs so images and widget references remain intact.
          // Allocate the destination first; shrink the source only after moving.
          for (const item of items) {
            await this.db.runAsync('UPDATE cheki_items SET record_id = ?, updated_at = ? WHERE id = ?',
              [newId, now, item.id]);
          }
          await this.updateRecord(record.id, { quantity: record.quantity - items.length });
        }
      }
      for (const id of new Set(ids)) {
        await this.updateItemFields(id, input);
        if (input.tags) {
          for (const tagId of new Set(input.tags.ids)) {
            if (input.tags.action === 'add') {
              await this.db.runAsync('INSERT OR IGNORE INTO cheki_item_tags (tag_id, item_id) VALUES (?, ?)', [tagId, id]);
            } else {
              await this.db.runAsync('DELETE FROM cheki_item_tags WHERE tag_id = ? AND item_id = ?', [tagId, id]);
            }
          }
        }
        if (input.isFavorite !== undefined) {
          await this.db.runAsync('UPDATE cheki_items SET is_favorite = ?, updated_at = ? WHERE id = ?',
            [input.isFavorite ? 1 : 0, toISODateTime(), id]);
        }
      }
    });
    this.changes.notify();
  }

  async updateItem(id: string, input: UpdateChekiItemInput): Promise<void> {
    await this.updateItemFields(id, input);
    this.changes.notify();
  }

  private async updateItemFields(id: string, input: UpdateChekiItemInput): Promise<void> {
    const fields: string[] = [];
    const values: Array<string | number | null> = [];
    if ('unitPrice' in input && input.unitPrice != null) {
      assertUnitPrice(input.unitPrice);
      fields.push('unit_price = ?');
      values.push(input.unitPrice);
    }
    if ('spec' in input && input.spec != null) {
      assertSpec(input.spec);
      fields.push('spec = ?');
      values.push(input.spec);
    }
    if ('notes' in input) {
      fields.push('notes = ?');
      values.push(input.notes ?? null);
    }
    if (fields.length === 0) return;
    fields.push('updated_at = ?');
    values.push(toISODateTime(), id);
    await this.db.runAsync(`UPDATE cheki_items SET ${fields.join(', ')} WHERE id = ?`, values);
  }

  async setItemFavorite(id: string, isFavorite: boolean): Promise<void> {
    await this.db.runAsync(
      'UPDATE cheki_items SET is_favorite = ?, updated_at = ? WHERE id = ?',
      [isFavorite ? 1 : 0, toISODateTime(), id],
    );
    this.changes.notify();
  }

  async updateItemWithImages(
    id: string,
    input: UpdateChekiItemWithImagesInput,
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      const item = await this.findItemById(id);
      if (!item) throw new Error('Cheki item not found');

      const currentUris = new Map(item.images.map((image) => [image.side, image.photo_uri]));
      if (currentUris.has('front') && input.images?.front === null) {
        throw new Error('A cheki front image cannot be removed');
      }
      await this.updateItem(id, input);
      if (input.tagIds !== undefined) {
        await this.db.runAsync('DELETE FROM cheki_item_tags WHERE item_id = ?', [id]);
        for (const tagId of new Set(input.tagIds)) {
          await this.db.runAsync('INSERT INTO cheki_item_tags (tag_id, item_id) VALUES (?, ?)', [tagId, id]);
        }
      }
      if ('isFavorite' in input) {
        await this.setItemFavorite(id, input.isFavorite === true);
      }

      // Add replacements before removals so an image side can be changed atomically.
      for (const side of ['front', 'back'] as const) {
        const nextUri = input.images?.[side];
        if (nextUri) await this.addOrReplaceItemImage(id, side, nextUri);
      }
      for (const side of ['front', 'back'] as const) {
        if (input.images?.[side] === null) {
          await this.removeItemImage(id, side);
        }
      }
    });
    this.changes.notify();
  }

  async addOrReplaceItemImage(
    itemId: string,
    side: ChekiImageSide,
    permanentUri: string,
  ): Promise<ChekiItemImage> {
    const item = await this.db.getFirstAsync<{ id: string }>(
      'SELECT id FROM cheki_items WHERE id = ?',
      [itemId],
    );
    if (!item) throw new Error('Cheki item not found');
    const existing = await this.db.getFirstAsync<ChekiItemImage>(
      'SELECT * FROM cheki_item_images WHERE item_id = ? AND side = ?',
      [itemId, side],
    );
    const now = toISODateTime();
    const image: ChekiItemImage = {
      id: existing?.id ?? this.createId(),
      item_id: itemId,
      side,
      photo_uri: permanentUri,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    await this.db.runAsync(
      `INSERT INTO cheki_item_images
         (id, item_id, side, photo_uri, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(item_id, side) DO UPDATE SET
         photo_uri = excluded.photo_uri,
         updated_at = excluded.updated_at`,
      [image.id, image.item_id, image.side, image.photo_uri, image.created_at, image.updated_at],
    );
    this.changes.notify();
    return image;
  }

  async removeItemImage(
    itemId: string,
    side: ChekiImageSide,
  ): Promise<{ removed: boolean; itemDeleted: boolean }> {
    if (side === 'front') {
      throw new Error('A cheki front image cannot be removed');
    }
    const existing = await this.db.getFirstAsync<{ id: string }>(
      'SELECT id FROM cheki_item_images WHERE item_id = ? AND side = ?',
      [itemId, side],
    );
    if (!existing) return { removed: false, itemDeleted: false };
    await this.db.runAsync(
      'DELETE FROM cheki_item_images WHERE item_id = ? AND side = ?',
      [itemId, side],
    );
    const item = await this.db.getFirstAsync<{ id: string }>(
      'SELECT id FROM cheki_items WHERE id = ?',
      [itemId],
    );
    this.changes.notify();
    return { removed: true, itemDeleted: item == null };
  }

  async deleteItem(id: string): Promise<void> {
    await this.deleteItems([id]);
  }

  async deleteItems(ids: string[]): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      for (const id of new Set(ids)) {
        const item = await this.db.getFirstAsync<{ record_id: string; quantity: number }>(
          `SELECT i.record_id, r.quantity FROM cheki_items i
           JOIN cheki_records r ON r.id = i.record_id WHERE i.id = ?`, [id]);
        if (!item) throw new Error('Cheki item not found');
        if (item.quantity <= 1) {
          await this.db.runAsync('DELETE FROM cheki_records WHERE id = ?', [item.record_id]);
        } else {
          await this.db.runAsync('DELETE FROM cheki_items WHERE id = ?', [id]);
          await this.db.runAsync(
            'UPDATE cheki_records SET quantity = quantity - 1, updated_at = ? WHERE id = ?',
            [toISODateTime(), item.record_id]);
        }
      }
    });
    this.changes.notify();
  }

  async findRecordById(id: string): Promise<ChekiRecordWithItems | null> {
    const record = await this.db.getFirstAsync<ChekiRecord>(
      'SELECT * FROM cheki_records WHERE id = ?',
      [id],
    );
    if (!record) return null;
    return { ...record, items: await this.findItemsForRecords([id]) };
  }

  async findRecords(filter: ChekiRecordFilter = {}): Promise<ChekiRecordWithItems[]> {
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (filter.tagIds?.length) {
      clauses.push(`EXISTS (SELECT 1 FROM cheki_items ti JOIN cheki_item_tags tt ON tt.item_id = ti.id
        WHERE ti.record_id = cheki_records.id AND tt.tag_id IN (${filter.tagIds.map(() => '?').join(',')}))`);
      params.push(...filter.tagIds);
    }
    if (filter.artistId) {
      clauses.push('artist_id = ?');
      params.push(filter.artistId);
    }
    if (filter.artistIds && filter.artistIds.length > 0) {
      clauses.push(`artist_id IN (${filter.artistIds.map(() => '?').join(', ')})`);
      params.push(...filter.artistIds);
    }
    if (filter.eventId) {
      clauses.push('event_id = ?');
      params.push(filter.eventId);
    }
    if (filter.date) {
      clauses.push("strftime('%Y-%m-%d', COALESCE(date, created_at)) = ?");
      params.push(filter.date);
    }
    if (filter.dateFrom) {
      clauses.push("strftime('%Y-%m-%d', COALESCE(date, created_at)) >= ?");
      params.push(filter.dateFrom);
    }
    if (filter.dateTo) {
      clauses.push("strftime('%Y-%m-%d', COALESCE(date, created_at)) <= ?");
      params.push(filter.dateTo);
    }
    if (filter.year != null) {
      clauses.push(`strftime('${filter.month == null ? '%Y' : '%Y-%m'}', COALESCE(date, created_at)) = ?`);
      params.push(
        filter.month == null
          ? String(filter.year)
          : `${filter.year}-${String(filter.month).padStart(2, '0')}`,
      );
    }
    if (filter.hasLinkedEvent) clauses.push('event_id IS NOT NULL');
    if (filter.hasNotes) {
      clauses.push(`(
        NULLIF(TRIM(notes), '') IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM cheki_items note_item
          WHERE note_item.record_id = cheki_records.id
            AND NULLIF(TRIM(note_item.notes), '') IS NOT NULL
        )
      )`);
    }
    if (filter.hasBackImage) {
      clauses.push(`EXISTS (
        SELECT 1
        FROM cheki_items back_item
        JOIN cheki_item_images back_image ON back_image.item_id = back_item.id
        WHERE back_item.record_id = cheki_records.id
          AND back_image.side = 'back'
      )`);
    }
    if (filter.imageStatus) {
      const imageItemCountSql = `(
        SELECT COUNT(DISTINCT status_item.id)
        FROM cheki_items status_item
        JOIN cheki_item_images status_image ON status_image.item_id = status_item.id
        WHERE status_item.record_id = cheki_records.id
      )`;
      if (filter.imageStatus === 'none') clauses.push(`${imageItemCountSql} = 0`);
      if (filter.imageStatus === 'partial') {
        clauses.push(`${imageItemCountSql} > 0 AND ${imageItemCountSql} < quantity`);
      }
      if (filter.imageStatus === 'complete') clauses.push(`${imageItemCountSql} = quantity`);
    }
    const records = await this.db.getAllAsync<ChekiRecord>(
      `SELECT * FROM cheki_records
       ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
       ORDER BY COALESCE(date, created_at) DESC, created_at DESC`,
      params,
    );
    const items = await this.findItemsForRecords(records.map((record) => record.id));
    const byRecord = new Map<string, ChekiItemWithImages[]>();
    for (const item of items) {
      const list = byRecord.get(item.record_id);
      if (list) list.push(item);
      else byRecord.set(item.record_id, [item]);
    }
    return records.map((record) => ({ ...record, items: byRecord.get(record.id) ?? [] }));
  }

  async findBrowseItems(filter: ChekiItemFilter = {}): Promise<ChekiBrowseItem[]> {
    const clauses = [
      'EXISTS (SELECT 1 FROM cheki_item_images visible_image WHERE visible_image.item_id = i.id)',
    ];
    const params: Array<string | number> = [];
    if (filter.artistIds && filter.artistIds.length > 0) {
      clauses.push(`r.artist_id IN (${filter.artistIds.map(() => '?').join(', ')})`);
      params.push(...filter.artistIds);
    }
    if (filter.eventId) {
      clauses.push('r.event_id = ?');
      params.push(filter.eventId);
    }
    if (filter.date) {
      clauses.push("strftime('%Y-%m-%d', COALESCE(r.date, r.created_at)) = ?");
      params.push(filter.date);
    }
    if (filter.dateFrom) {
      clauses.push("strftime('%Y-%m-%d', COALESCE(r.date, r.created_at)) >= ?");
      params.push(filter.dateFrom);
    }
    if (filter.dateTo) {
      clauses.push("strftime('%Y-%m-%d', COALESCE(r.date, r.created_at)) <= ?");
      params.push(filter.dateTo);
    }
    if (filter.tagIds?.length) {
      clauses.push(`EXISTS (SELECT 1 FROM cheki_item_tags tt WHERE tt.item_id = i.id
        AND tt.tag_id IN (${filter.tagIds.map(() => '?').join(',')}))`);
      params.push(...filter.tagIds);
    }
    if (filter.specs && filter.specs.length > 0) {
      filter.specs.forEach(assertSpec);
      clauses.push(`i.spec IN (${filter.specs.map(() => '?').join(', ')})`);
      params.push(...filter.specs);
    }
    if (filter.hasLinkedEvent) clauses.push('r.event_id IS NOT NULL');
    if (filter.hasNotes) clauses.push("NULLIF(TRIM(i.notes), '') IS NOT NULL");
    if (filter.isFavorite) clauses.push('i.is_favorite = 1');
    if (filter.hasBackImage) {
      clauses.push(`EXISTS (
        SELECT 1 FROM cheki_item_images back_image
        WHERE back_image.item_id = i.id AND back_image.side = 'back'
      )`);
    }

    const rows = await this.db.getAllAsync<ChekiItem & {
      parent_event_id: string | null;
      parent_artist_id: string | null;
      parent_date: string | null;
      parent_quantity: number;
      parent_notes: string | null;
      parent_created_at: string;
      parent_updated_at: string;
    }>(
      `SELECT i.*,
         r.event_id AS parent_event_id,
         r.artist_id AS parent_artist_id,
         r.date AS parent_date,
         r.quantity AS parent_quantity,
         r.notes AS parent_notes,
         r.created_at AS parent_created_at,
         r.updated_at AS parent_updated_at
       FROM cheki_items i
       JOIN cheki_records r ON r.id = i.record_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY COALESCE(r.date, r.created_at) DESC, r.created_at DESC,
                i.sort_order, i.created_at, i.id`,
      params,
    );
    if (rows.length === 0) return [];
    const images = await this.db.getAllAsync<ChekiItemImage>(
      `SELECT * FROM cheki_item_images
       WHERE item_id IN (${rows.map(() => '?').join(', ')})
       ORDER BY item_id, CASE side WHEN 'front' THEN 0 ELSE 1 END, created_at, id`,
      rows.map((item) => item.id),
    );
    const imagesByItem = new Map<string, ChekiItemImage[]>();
    for (const image of images) {
      const current = imagesByItem.get(image.item_id);
      if (current) current.push(image);
      else imagesByItem.set(image.item_id, [image]);
    }
    return rows.map((row) => {
      const {
        parent_event_id,
        parent_artist_id,
        parent_date,
        parent_quantity,
        parent_notes,
        parent_created_at,
        parent_updated_at,
        ...item
      } = row;
      return {
        ...item,
        images: imagesByItem.get(item.id) ?? [],
        record: {
          id: item.record_id,
          event_id: parent_event_id,
          artist_id: parent_artist_id,
          date: parent_date,
          quantity: parent_quantity,
          notes: parent_notes,
          created_at: parent_created_at,
          updated_at: parent_updated_at,
        },
      };
    });
  }

  async findItemById(id: string): Promise<ChekiItemWithImages | null> {
    const items = await this.findItems('i.id = ?', [id]);
    return items[0] ?? null;
  }

  async findFavoriteItems(): Promise<ChekiItemWithImages[]> {
    return this.findItems('i.is_favorite = 1', []);
  }

  async getStatistics(filter: ChekiRecordFilter = {}): Promise<ChekiStatistics> {
    const records = await this.findRecords(filter);
    return {
      quantity: records.reduce((sum, record) => sum + record.quantity, 0),
      totalPrice: records.reduce(
        (sum, record) => sum + record.items.reduce((itemSum, item) => itemSum + item.unit_price, 0),
        0,
      ),
      archivedItems: records.reduce(
        (sum, record) => sum + record.items.filter((item) => item.images.length > 0).length,
        0,
      ),
      images: records.reduce(
        (sum, record) => sum + record.items.reduce((itemSum, item) => itemSum + item.images.length, 0),
        0,
      ),
      favorites: records.reduce(
        (sum, record) => sum + record.items.filter((item) => item.is_favorite === 1).length,
        0,
      ),
    };
  }

  private async findItemsForRecords(recordIds: string[]): Promise<ChekiItemWithImages[]> {
    if (recordIds.length === 0) return [];
    return this.findItems(
      `i.record_id IN (${recordIds.map(() => '?').join(', ')})`,
      recordIds,
    );
  }

  private async findItems(
    where: string,
    params: Array<string | number>,
  ): Promise<ChekiItemWithImages[]> {
    const items = await this.db.getAllAsync<ChekiItem>(
      `SELECT i.* FROM cheki_items i
       WHERE ${where}
       ORDER BY i.record_id, i.sort_order, i.created_at, i.id`,
      params,
    );
    if (items.length === 0) return [];
    const images = await this.db.getAllAsync<ChekiItemImage>(
      `SELECT * FROM cheki_item_images
       WHERE item_id IN (${items.map(() => '?').join(', ')})
       ORDER BY item_id, CASE side WHEN 'front' THEN 0 ELSE 1 END, created_at, id`,
      items.map((item) => item.id),
    );
    const byItem = new Map<string, ChekiItemImage[]>();
    for (const image of images) {
      const list = byItem.get(image.item_id);
      if (list) list.push(image);
      else byItem.set(image.item_id, [image]);
    }
    return items.map((item) => ({ ...item, images: byItem.get(item.id) ?? [] }));
  }
}
