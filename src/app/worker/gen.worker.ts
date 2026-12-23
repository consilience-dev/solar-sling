import { serve } from './host';
import { gameKit } from './kit';

serve(gameKit, self as unknown as Parameters<typeof serve>[1]);
