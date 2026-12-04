// Transport mode labels and Lucide icons for route options. Used by the route page and the map legend.
import Car from 'lucide-svelte/icons/car';
import Bus from 'lucide-svelte/icons/bus';
import Footprints from 'lucide-svelte/icons/footprints';
import Plane from 'lucide-svelte/icons/plane';
import TrainFront from 'lucide-svelte/icons/train-front';
import type { RouteOption } from '../api/generated';
import type { MessageKey } from '../i18n/en';
import type { IconComponent } from '../ui/icon-types';

export type RouteMode = RouteOption['mode'];

export const TRANSPORT_MODES: readonly { mode: RouteMode; label: MessageKey; icon: IconComponent }[] = [
  { mode: 'walk', label: 'transport.walk', icon: Footprints },
  { mode: 'vehicle', label: 'transport.vehicle', icon: Car },
  { mode: 'bus', label: 'transport.bus', icon: Bus },
  { mode: 'train', label: 'transport.train', icon: TrainFront },
  { mode: 'plane', label: 'transport.plane', icon: Plane },
];
