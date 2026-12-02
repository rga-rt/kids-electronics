// happy-dom reports navigator.language as 'en-US'; pin it so locale tests are deterministic.
Object.defineProperty(window.navigator, 'language', { value: 'es-MX', configurable: true })
