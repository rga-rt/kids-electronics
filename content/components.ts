import type { Localized } from './schema'
import type { PlaceableKind } from '../lib/circuit/doc'

export interface ComponentCard {
  name: Localized
  what: Localized
  does: Localized
  try: Localized
  unitsNote?: Localized
}

// Each section is at most 25 words per language. Spanish is written first, English separately.
export const COMPONENT_CARDS: Record<PlaceableKind, ComponentCard> = {
  battery: {
    name: { es: 'Pila', en: 'Battery' },
    what: { es: 'Una pila guarda energía y la empuja por el circuito.', en: 'A battery stores energy and pushes it around the circuit.' },
    does: {
      es: 'Empuja la corriente por el polo + y la recibe de vuelta por el polo −, si el camino está cerrado.',
      en: 'It pushes current out of the + end and takes it back at the − end, as long as the path is a closed loop.',
    },
    try: { es: 'Prueba: toca el botón del voltaje para una pila más fuerte. ¿Brilla más el foco?', en: 'Try: tap the voltage button for a stronger battery. Does the lamp glow brighter?' },
    unitsNote: {
      es: 'El voltaje se mide en voltios (V). Una pila de 3 V empuja la corriente con menos fuerza que una de 9 V.',
      en: 'Voltage is measured in volts (V). A 3 V battery pushes current less hard than a 9 V one.',
    },
  },
  lamp: {
    name: { es: 'Foco', en: 'Lamp' },
    what: { es: 'Un foco es una luz que se enciende cuando la corriente lo atraviesa.', en: 'A lamp is a light that glows when current flows through it.' },
    does: {
      es: 'Mientras más corriente pasa, más brilla. Si falta un cable, se queda apagado.',
      en: 'The more current flows, the brighter it glows. If a wire is missing, it stays dark.',
    },
    try: { es: 'Prueba: abre el interruptor. ¿Qué le pasa al foco?', en: 'Try: open the switch. What happens to the lamp?' },
  },
  led: {
    name: { es: 'LED', en: 'LED' },
    what: { es: 'Una lucecita que brilla cuando la corriente pasa por ella.', en: 'A tiny light that glows when current flows through it.' },
    does: {
      es: 'Solo deja pasar la corriente en un sentido: la pata + mira hacia la pila. Sin resistencia, se puede quemar.',
      en: 'Current only goes through one way: the + leg faces the battery. With no resistor, it can burn out.',
    },
    try: { es: 'Prueba: quita la resistencia. ¿Qué le pasa al LED?', en: 'Try: take out the resistor. What happens to the LED?' },
    unitsNote: {
      es: 'La corriente del LED se mide en miliamperios (mA). A casi todos los LED les gustan unos 20 mA.',
      en: 'LED current is measured in milliamps (mA). Most LEDs are happy at around 20 mA.',
    },
  },
  resistor: {
    name: { es: 'Resistencia', en: 'Resistor' },
    what: { es: 'Una resistencia frena un poquito la corriente para cuidar a las demás piezas.', en: 'A resistor slows the current down a little to protect the other parts.' },
    does: {
      es: 'Mientras más grande es su número, menos corriente deja pasar.',
      en: 'The bigger its number, the less current it lets through.',
    },
    try: { es: 'Prueba: toca el botón del valor para una resistencia más grande. ¿Brilla menos el LED?', en: 'Try: tap the value button for a bigger resistor. Is the LED dimmer?' },
    unitsNote: {
      es: 'Se mide en ohmios (Ω). Una resistencia de 330 Ω deja pasar más corriente que una de 1000 Ω.',
      en: 'It is measured in ohms (Ω). A 330 Ω resistor lets more current through than a 1000 Ω one.',
    },
  },
  switch: {
    name: { es: 'Interruptor', en: 'Switch' },
    what: { es: 'Un interruptor abre o cierra el camino de la corriente.', en: 'A switch opens or closes the path for the current.' },
    does: {
      es: 'Cerrado, la corriente pasa. Abierto, el camino se corta y todo se apaga.',
      en: 'Closed, current flows. Open, the path is cut and everything goes dark.',
    },
    try: { es: 'Prueba: toca el interruptor. ¿Se apaga el foco?', en: 'Try: tap the switch. Does the lamp go out?' },
  },
  button: {
    name: { es: 'Botón', en: 'Button' },
    what: { es: 'Un botón es un interruptor que solo funciona mientras lo aprietas.', en: 'A button is a switch that only works while you press it.' },
    does: {
      es: 'Mantenlo apretado y la corriente pasa. Suéltalo y se corta.',
      en: 'Hold it down and current flows. Let go and it stops.',
    },
    try: { es: 'Prueba: aprieta el botón sin soltarlo. ¿Qué hace el foco?', en: 'Try: press and hold the button. What does the lamp do?' },
  },
  knob: {
    name: { es: 'Perilla', en: 'Dimmer knob' },
    what: { es: 'Una perilla es una resistencia que puedes cambiar al girarla.', en: 'A dimmer knob is a resistor you can change by turning it.' },
    does: {
      es: 'Al girarla, cambia la resistencia entre la pata central y las otras dos. Con más resistencia, pasa menos corriente.',
      en: 'Turning it changes the resistance between the middle leg and the other two. More resistance lets less current through.',
    },
    try: {
      es: 'Prueba: conecta la pata central y una de las otras dos a un LED con su resistencia. Luego gírala despacio. ¿Cuándo brilla más?',
      en: 'Try: wire the middle leg and one of the other two to an LED and its resistor. Then turn it slowly. When is it brightest?',
    },
    unitsNote: {
      es: 'Se mide en ohmios (Ω). La perilla de 1 kΩ va bien con los LED. La de 50 Ω va bien con los motores.',
      en: 'It is measured in ohms (Ω). The 1 kΩ knob suits LEDs. The 50 Ω knob suits motors.',
    },
  },
  buzzer: {
    name: { es: 'Zumbador', en: 'Buzzer' },
    what: { es: 'Un zumbador es una pieza que hace ruido cuando la corriente pasa por ella.', en: 'A buzzer is a part that makes a sound when current flows through it.' },
    does: {
      es: 'Con una pila más fuerte, el sonido sube de volumen y se hace más agudo. Si el camino se corta, se calla.',
      en: 'A stronger battery makes it sound louder and higher. If the path is broken, it goes quiet.',
    },
    try: {
      es: 'Prueba: conecta el zumbador con un botón y toca un ritmo. ¡Es tu propio timbre!',
      en: 'Try: wire the buzzer to a button and tap out a rhythm. It’s your very own doorbell!',
    },
    unitsNote: {
      es: 'Su resistencia es de 300 ohmios (Ω). No tiene lado + ni −: suena igual en los dos sentidos.',
      en: 'Its resistance is 300 ohms (Ω). It has no + or − side: it sounds the same either way round.',
    },
  },
  motor: {
    name: { es: 'Motor', en: 'Motor' },
    what: { es: 'Un motor usa la corriente para girar. Este hace dar vueltas a una hélice.', en: 'A motor uses current to spin. This one turns a propeller round and round.' },
    does: {
      es: 'El punto rojo marca su lado +. Si intercambias sus dos cables, gira al revés. Con más corriente, va más rápido.',
      en: 'The red dot marks its + side. Swap its two wires and it spins backwards. More current makes it go faster.',
    },
    try: {
      es: 'Prueba: conecta el punto rojo al + de la pila y la otra punta al −. Luego intercambia los cables. ¿Hacia dónde gira ahora?',
      en: 'Try: connect the red dot to the battery’s + and the other end to the −. Then swap the wires. Which way does it spin?',
    },
    unitsNote: {
      es: 'Su resistencia es de solo 10 ohmios (Ω), así que pide mucha corriente. Aguanta hasta 12 voltios (V).',
      en: 'Its resistance is only 10 ohms (Ω), so it draws lots of current. It can take up to 12 volts (V).',
    },
  },
  transistor: {
    name: { es: 'Transistor', en: 'Transistor' },
    what: {
      es: 'Un transistor es un interruptor sin partes que se mueven: una corriente chiquita controla una grande.',
      en: 'A transistor is a switch with no moving parts: a tiny current controls a big one.',
    },
    does: {
      es: 'Una corriente pequeña en la base (B) deja pasar una corriente cien veces mayor del colector (C) al emisor (E).',
      en: 'A small current into the base (B) lets a current a hundred times bigger flow from the collector (C) to the emitter (E).',
    },
    try: {
      es: 'Prueba: pon el motor en el colector y una resistencia de 1 kΩ en la base. Luego usa una de 10 kΩ. ¿Qué cambia?',
      en: 'Try: put the motor on the collector and a 1 kΩ resistor on the base. Then use a 10 kΩ one. What changes?',
    },
    unitsNote: {
      es: 'Nunca conectes la base directo al +: sin resistencia, se quema. Aguanta hasta 2 vatios (W).',
      en: 'Never wire the base straight to +: with no resistor, it burns out. It can take up to 2 watts (W).',
    },
  },
  touch: {
    name: { es: 'Placa táctil', en: 'Touch pad' },
    what: { es: 'Una placa táctil deja pasar la corriente por tu dedo mientras la tocas.', en: 'A touch pad lets current flow through your finger while you touch it.' },
    does: {
      es: 'Tocada, la corriente pasa, pero muy poca. Suéltala y se corta.',
      en: 'Touched, current flows, but only a little. Let go and it stops.',
    },
    try: { es: 'Prueba: tócala sin soltar. ¿Se enciende el LED?', en: 'Try: touch and hold it. Does the LED light up?' },
    unitsNote: {
      es: 'Un dedo tiene unos 100 000 ohmios (Ω): casi no deja pasar corriente.',
      en: 'A finger is about 100,000 ohms (Ω): it lets very little current through.',
    },
  },
  reed: {
    name: { es: 'Interruptor de láminas', en: 'Reed switch' },
    what: { es: 'Un interruptor de láminas es un interruptor dentro de un tubito de vidrio.', en: 'A reed switch is a switch inside a tiny glass tube.' },
    does: {
      es: 'Con un imán cerca se cierra y deja pasar la corriente. Sin imán, se abre.',
      en: 'With a magnet close by it closes and lets current through. Without one, it opens.',
    },
    try: { es: 'Prueba: acerca el imán al interruptor. ¿Se enciende el LED?', en: 'Try: bring the magnet close to the switch. Does the LED light up?' },
  },
  magnet: {
    name: { es: 'Imán', en: 'Magnet' },
    what: { es: 'Un imán atrae al hierro sin tocarlo. Aquí no tiene cables.', en: 'A magnet pulls on iron without touching it. Here it has no wires.' },
    does: {
      es: 'Cierra cualquier interruptor de láminas que tenga cerca, sin cables.',
      en: 'It closes any reed switch near it, with no wires.',
    },
    try: { es: 'Prueba: aleja el imán poco a poco. ¿Cuándo se apaga el LED?', en: 'Try: move the magnet away slowly. When does the LED go out?' },
  },
  capacitor: {
    name: { es: 'Capacitor', en: 'Capacitor' },
    what: {
      es: 'Un capacitor guarda un poquito de electricidad, como una pila diminuta que se llena y se vacía.',
      en: 'A capacitor stores a little electricity, like a tiny battery that fills up and empties.',
    },
    does: {
      es: 'Se llena mientras una pila le empuja corriente. Conéctalo con la pata + hacia el lado positivo. Al revés se estropea.',
      en: 'It fills up while a battery pushes current into it. Connect it with the + leg toward the positive side. Backwards, it breaks.',
    },
    try: {
      es: 'Prueba: conéctalo a una pila con una resistencia de 10 kΩ y mira cómo se llena. Luego toca el botón de vaciar.',
      en: 'Try: connect it to a battery with a 10 kΩ resistor and watch it fill up. Then tap the empty button.',
    },
    unitsNote: {
      es: 'Se mide en microfaradios (µF). Aguanta hasta 16 voltios (V): con más voltaje, se estropea.',
      en: 'It is measured in microfarads (µF). It can take up to 16 volts (V): with more voltage, it breaks.',
    },
  },
  timer555: {
    name: { es: 'Temporizador 555', en: '555 timer' },
    what: {
      es: 'El 555 es un relojito que hace parpadear una luz o sonar un pitido solo, según una resistencia y un capacitor.',
      en: 'A 555 is a tiny clock that makes a light blink or a sound beep by itself, set by a resistor and a capacitor.',
    },
    does: {
      es: 'Patas: 1 GND, 2 TRIG, 3 OUT, 6 THR, 7 DIS, 8 VCC. La luz o el pitido van en OUT. Necesita 9 V.',
      en: 'Pins: 1 GND, 2 TRIG, 3 OUT, 6 THR, 7 DIS, 8 VCC. Connect the light or the buzzer to OUT. It needs 9 V.',
    },
    try: {
      es: 'Prueba: pon una pila de 9 V y un LED con su resistencia en OUT. Con menos de unos 4,5 V se duerme.',
      en: 'Try: use a 9 V battery and an LED with its resistor on OUT. Below about 4.5 V it goes to sleep.',
    },
    unitsNote: {
      es: 'Aguanta hasta 16 V. Con la pila al revés se estropea.',
      en: 'It can take up to 16 V. With the battery backwards, it breaks.',
    },
  },
  counter4017: {
    name: { es: 'Contador', en: 'Counter chip' },
    what: {
      es: 'El contador cuenta los pulsos que le llegan y enciende una salida distinta cada vez.',
      en: 'A counter chip counts the pulses it gets and lights a different output each time.',
    },
    does: {
      es: 'Cada pulso en CLK enciende la salida siguiente, de Q0 a Q5. RST vuelve a empezar. Necesita 9 V.',
      en: 'Each pulse on CLK lights the next output, from Q0 to Q5. RST starts over. It needs 9 V.',
    },
    try: {
      es: 'Prueba: pon un 555 que mande pulsos a CLK y un LED con su resistencia en cada salida.',
      en: 'Try: let a 555 send pulses to CLK and put an LED with its resistor on each output.',
    },
    unitsNote: {
      es: 'Aguanta hasta 16 V. Con la pila al revés se estropea.',
      en: 'It can take up to 16 V. With the battery backwards, it breaks.',
    },
  },
  ldr: {
    name: { es: 'Sensor de luz', en: 'Light sensor' },
    what: { es: 'Un sensor de luz es una resistencia que cambia con la luz que recibe.', en: 'A light sensor is a resistor that changes with the light it gets.' },
    does: {
      es: 'Con mucha luz deja pasar bastante corriente. En la oscuridad casi no deja pasar nada.',
      en: 'In bright light it lets plenty of current through. In the dark it lets almost none through.',
    },
    try: {
      es: 'Prueba: ponlo en serie con un LED y su resistencia. Desliza su control hacia la luna. ¿Qué le pasa al LED?',
      en: 'Try: wire it in a row with an LED and its resistor. Slide its control to the moon. What happens to the LED?',
    },
    unitsNote: {
      es: 'Su resistencia va de unos 300 ohmios (Ω) con mucha luz a unos 200 000 Ω en la oscuridad.',
      en: 'Its resistance goes from about 300 ohms (Ω) in bright light to about 200,000 Ω in the dark.',
    },
  },
}

/** The multimeter is a tool, not a part: its card shows in the meter panel. Spanish first, English separately. */
export const METER_CARD: ComponentCard = {
  name: { es: 'Multímetro', en: 'Multimeter' },
  what: { es: 'Un multímetro es una herramienta que mide la electricidad de tu circuito.', en: 'A multimeter is a tool that measures the electricity in your circuit.' },
  does: {
    es: 'Pon la sonda roja y la negra en dos terminales para ver los voltios. Toca un cable para ver la corriente.',
    en: 'Put the red and black probes on two terminals to see volts. Tap a wire to see the current.',
  },
  try: { es: 'Prueba: pon las sondas en los dos polos de la pila. ¿Cuántos voltios marca?', en: 'Try: put the probes on the two ends of the battery. How many volts does it show?' },
  unitsNote: {
    es: 'Los voltios (V) miden el empujón de la pila. Los miliamperios (mA) miden cuánta corriente pasa.',
    en: 'Volts (V) measure how hard the battery pushes. Milliamps (mA) measure how much current flows.',
  },
}
