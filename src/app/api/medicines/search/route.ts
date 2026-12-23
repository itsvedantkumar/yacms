import { searchMedicines } from '@/services/stock';
import { searchRoute } from '../../search-route';

export const POST = searchRoute(searchMedicines);
