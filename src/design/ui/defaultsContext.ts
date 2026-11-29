// The user's defaults, wherever something new is made.
import { createContext, useContext } from 'react';
import { FACTORY_DEFAULTS, type Defaults } from '../core/defaults';

export const DefaultsContext = createContext<Defaults>(FACTORY_DEFAULTS);

export const useDefaults = () => useContext(DefaultsContext);
