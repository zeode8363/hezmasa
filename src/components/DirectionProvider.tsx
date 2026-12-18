import { createContext, useContext, type ReactNode } from 'react';

type Direction = 'rtl' | 'ltr';

const DirectionContext = createContext<Direction>('rtl');

export function DirectionProvider({
  dir = 'rtl',
  children,
}: {
  dir?: Direction;
  children: ReactNode;
}) {
  return (
    <DirectionContext.Provider value={dir}>
      <div dir={dir} className="contents">
        {children}
      </div>
    </DirectionContext.Provider>
  );
}

export function useDirection(): Direction {
  return useContext(DirectionContext);
}
