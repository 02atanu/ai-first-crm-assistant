import { configureStore } from '@reduxjs/toolkit';
import interactionReducer from './interactionSlice';

// Configure and export the centralized Redux store
export const store = configureStore({
  reducer: {
    // Maps our interactionSlice state to state.interaction in components
    interaction: interactionReducer,
  },
  // Automatically includes standard middleware like Redux Thunk and enabling Redux DevTools
  devTools: process.env.NODE_ENV !== 'production',
});