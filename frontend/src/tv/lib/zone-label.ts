import type { ZoneCard } from '../state/types.ts'

export const zoneName = (zone: Pick<ZoneCard, 'name'>) => zone.name.replace(/\s*ZONE$/, '')
