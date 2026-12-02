import { RegeneratorProps } from '../../types/regenerator';
import {
  getCommunityRulesContract,
  REGENERATOR_USER_TYPE,
  regeneratorRulesContract,
} from '../blockchain/contracts';
import { parseRegenerator } from './parseRegenerator';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export const REGENERATORS_PAGE_SIZE = 100;

/** Number of regenerators ever registered; ids go from 1 to this total. */
export async function getRegeneratorsTotal(): Promise<number> {
  const communityRules = await getCommunityRulesContract();
  return Number(
    await communityRules.methods
      .userTypesTotalCount(REGENERATOR_USER_TYPE)
      .call(),
  );
}

async function getById(id: number): Promise<RegeneratorProps | null> {
  const address = (await regeneratorRulesContract.methods
    .regeneratorsAddress(id)
    .call()) as unknown as string;
  if (!address || address === ZERO_ADDRESS) return null;
  return parseRegenerator(
    await regeneratorRulesContract.methods.getRegenerator(address).call(),
  );
}

/**
 * One page of regenerators in id order, oldest first: ids `firstId` up to
 * `firstId + count - 1`, capped at `total`. Fully invalidated regenerators are
 * left out because they can no longer be inspected, so a page may hold fewer
 * than `count` items.
 */
export async function getRegeneratorsPage(
  firstId: number,
  total: number,
  count = REGENERATORS_PAGE_SIZE,
): Promise<RegeneratorProps[]> {
  const lastId = Math.min(total, firstId + count - 1);
  const ids = Array.from(
    { length: Math.max(0, lastId - firstId + 1) },
    (_, i) => firstId + i,
  );
  const regenerators = await Promise.all(ids.map(getById));
  return regenerators.filter(
    (r): r is RegeneratorProps => !!r && !r.isFullyInvalidated,
  );
}

/** A single regenerator by id, or null when it does not exist or was invalidated. */
export async function getRegeneratorById(
  id: number,
): Promise<RegeneratorProps | null> {
  const regenerator = await getById(id);
  return regenerator && !regenerator.isFullyInvalidated ? regenerator : null;
}
