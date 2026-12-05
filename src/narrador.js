// El narrador: frases épicas y variadas para cada momento de la partida.
import { ROLES } from './roles.js';

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const o = (p) => (p.genero === 'f' ? 'a' : 'o'); // terminación según género
const rol = (p) => ROLES[p.roleId].name;
// 'la Sacerdotisa', 'el Cazador'... para el personaje que el Loco creía ser
const conArticulo = (r) => (['vidente', 'sacerdotisa'].includes(r) ? 'la ' : 'el ') + ROLES[r].name;
const lista = (nombres) => (nombres.length > 1 ? nombres.slice(0, -1).join(', ') + ' y ' + nombres.at(-1) : nombres[0]);

export const N = {
  primeraNoche: (rng) => pick([
    'La niebla trepa por los muros de la catedral y las campanas enmudecen. Algo antiguo despertó bajo la ciudad. Cae la primera noche.',
    'Los faroles parpadean uno a uno. Esta noche, entre ustedes, caminan criaturas que no son humanas. Cierren las puertas. Cae la primera noche.',
  ], rng),
  noche: (n, rng) => pick([
    `La luna se esconde tras nubes de ceniza. Los perros aúllan sin motivo. Cae la noche ${n}.`,
    `Las calles quedan vacías y el viento arrastra susurros que nadie quiere escuchar. Cae la noche ${n}.`,
    `Se apagan las velas en las ventanas. En algún callejón, algo afila sus garras. Cae la noche ${n}.`,
  ], rng),
  muerto: (p, rng) => pick([
    `El alba revela el horror: ${p.name} yace sobre el empedrado, con la piel marcada por garras y un olor a azufre que no se va. Las marcas son de demonio. Era ${rol(p)}.`,
    `Encontraron a ${p.name} al pie de su puerta, con los ojos abiertos y símbolos quemados en la piel. Marcas de demonio. Era ${rol(p)}.`,
    `Un rastro de sangre lleva hasta el cuerpo de ${p.name}. Nadie humano pudo hacer esto: tiene marcas de demonio. Era ${rol(p)}.`,
  ], rng),
  exorcizado: (p, rng) => pick([
    `Un alarido infernal sacudió la ciudad a medianoche. Al amanecer, de ${p.name} solo quedan cenizas humeantes y agua bendita. Era ${rol(p)}.`,
    `El exorcismo cumplió su obra: ${p.name} ardió con un fuego que no da calor. Era ${rol(p)}.`,
  ], rng),
  desaparecido: (p, rng) => pick([
    `La casa de ${p.name} amaneció vacía: la puerta abierta, la cama fría, ni una huella. ${p.name} está desaparecid${o(p)}.`,
    `Alguien vio a ${p.name} caminar hacia la niebla, como si alguien l${o(p) === 'a' ? 'a' : 'o'} llamara. Nunca volvió. Está desaparecid${o(p)}.`,
    `Solo quedó el sombrero de ${p.name} en medio de la calle. De ${p.name}, nada. Desaparecid${o(p)}.`,
  ], rng),
  salvado: (rng) => pick([
    'Un grito desgarró la noche... pero al amanecer todos respiran. Una fuerza invisible arrancó a alguien de las garras del mal.',
    'Hubo sangre en la puerta de alguien, pero no hubo cuerpo. Esta noche, la luz fue más fuerte que la oscuridad.',
  ], rng),
  tranquila: (rng) => pick([
    'La noche pasó en un silencio inquietante. Nadie murió... esta vez.',
    'Amanece sin muertos. Pero en la ciudad nadie se atreve a sonreír: el mal solo está esperando.',
  ], rng),
  resucitado: (p, rng) => pick([
    `Contra toda razón, en la morgue, ${p.name} abre los ojos y respira. El frasco del médico obró un milagro.`,
    `La tierra de la tumba de ${p.name} se mueve. ${p.name} vuelve a caminar entre los vivos.`,
  ], rng),
  regreso: (p, rng) => pick([
    `${p.name} reapareció en la plaza al amanecer, pálid${o(p)} y con la mirada perdida. No recuerda nada de lo que le pasó.`,
    `Las campanas sonaron solas: ${p.name} volvió de la niebla, empapad${o(p)} y en silencio. Cuando le preguntan dónde estuvo, solo niega con la cabeza: no recuerda qué le pasó.`,
    `Entre la bruma aparece ${p.name}, descalz${o(p)} y temblando. Tiene la ropa rasgada y la mente en blanco: no recuerda nada de lo que vivió en la niebla.`,
  ], rng),
  ejecutadoDemonio: (p, votos, rng) => pick([
    `La multitud arrastra a ${p.name} hasta la horca (${votos} votos). Cuando la soga se tensa, su piel se agrieta, asoman los cuernos y un chillido infernal llena la plaza. ¡Era ${rol(p)}!`,
    `${votos} voces condenan a ${p.name}. En el último aliento, sus ojos se vuelven brasas y el olor a azufre lo delata: era ${rol(p)}.`,
  ], rng),
  // El Acólito no es un demonio, pero al morir el pueblo descubre las marcas del pacto en su piel
  muertoAcolito: (p, rng) => pick([
    `El alba revela a ${p.name} tendid${o(p)} sobre el empedrado. Al abrirle la camisa, el pueblo retrocede: un pentagrama grabado a fuego en el pecho y símbolos en las muñecas. Son las marcas del pacto. ${p.name} era el Acólito Satánico, un traidor al servicio de los demonios.`,
    `Encontraron a ${p.name} sin vida, y en su piel, las marcas del pacto: un pentagrama sobre el corazón y runas en los brazos. Nadie lo esperaba. ${p.name} era el Acólito Satánico, y servía a los demonios.`,
  ], rng),
  ejecutadoAcolito: (p, votos, rng) => pick([
    `La multitud arrastra a ${p.name} hasta la horca (${votos} votos). No hay azufre ni garras... pero cuando el verdugo le arranca la camisa, aparece un pentagrama grabado a fuego en su pecho. ¡Las marcas del pacto! ${p.name} era el Acólito Satánico. «¡Traidor!», grita la plaza entera.`,
    `${votos} voces condenan a ${p.name}. Al colgarl${o(p)}, la camisa se rasga y deja ver runas negras en las muñecas y un pentagrama sobre el corazón. No era un demonio, pero los servía: era el Acólito Satánico. La plaza estalla en un solo grito: «¡Traidor!».`,
  ], rng),
  muertoViajero: (p, rng) => pick([
    `El alba revela a ${p.name} sobre el empedrado, con marcas de demonio. En su muñeca, un reloj que nadie sabe fabricar, con engranajes que giran solos. En el bolsillo, una nota manchada de sangre: «Volver al 4 de mayo de 1891. Salvar al pueblo. Sobrevivir». Nadie entiende qué significa. Y lo más extraño: nadie recuerda haber visto nunca a ${p.genero === 'f' ? 'esa mujer' : 'ese hombre'} antes. Era el Viajero del Tiempo.`,
    `Encontraron a ${p.name} sin vida y con marcas de demonio. Junto a su mano, un reloj imposible seguía haciendo tic tac... hacia atrás. Y una nota: «Volver al 4 de mayo de 1891». El pueblo se mira en silencio: nadie l${o(p)} había visto jamás por estas calles. Era el Viajero del Tiempo.`,
  ], rng),
  ejecutadoViajero: (p, votos, rng) => pick([
    `La multitud arrastra a ${p.name} hasta la horca (${votos} votos). Al revisarle la ropa, el verdugo encuentra un reloj de engranajes imposibles y una nota: «Volver al 4 de mayo de 1891. Salvar al pueblo. Sobrevivir». Un murmullo recorre la plaza. Nadie entiende la nota... y nadie recuerda haber visto nunca a ${p.genero === 'f' ? 'esa mujer' : 'ese hombre'}. No era un demonio: era el Viajero del Tiempo.`,
    `${votos} voces condenan a ${p.name}. Cuando cae, de su manga rueda un reloj extraño cuyas agujas giran al revés, y del bolsillo, una nota que habla de un día que todavía no llegó. Nadie l${o(p)} conocía. Nadie sabe de dónde vino. Era el Viajero del Tiempo.`,
  ], rng),
  muertoLoco: (p, rng) => p.rolFalso === 'acolito' ? pick([
    `El alba revela a ${p.name} sobre el empedrado, con marcas de demonio. Al abrirle la camisa aparece un pentagrama en el pecho y runas en los brazos... pero no están grabados a fuego: son de tinta, y con un poco de agua se corren. Juraba servir al Demonio Rey. Nunca hizo ningún pacto: era el Habitante Loco.`,
    `Encontraron a ${p.name} sin vida. En la piel, símbolos del pacto... dibujados con tinta, torcidos, con faltas. El pueblo no sabe si reír o persignarse. Se creía el Acólito Satánico. Era el Habitante Loco.`,
  ], rng) : p.rolFalso === 'viajero' ? pick([
    `El alba revela a ${p.name} sobre el empedrado, con marcas de demonio. En su muñeca, un reloj de juguete con planetas pintados. En el bolsillo, una nota con letra temblorosa: «Soy un viajero del tiempo». Nunca viajó a ningún lado: era el Habitante Loco.`,
    `Encontraron a ${p.name} sin vida, aferrad${p.genero === 'f' ? 'a' : 'o'} a un reloj de juguete que no marca la hora. Y una nota: «Soy un viajero del tiempo». Era el Habitante Loco.`,
  ], rng) : pick([
    `El alba revela a ${p.name} sobre el empedrado, con marcas de demonio. En su casa encuentran paredes llenas de garabatos, velas, amuletos de juguete... Juraba ser ${conArticulo(p.rolFalso)}, pero nunca tuvo ningún poder. Era el Habitante Loco.`,
    `Encontraron a ${p.name} sin vida, con marcas de demonio y una sonrisa torcida. Hablaba solo, decía ser ${conArticulo(p.rolFalso)}... y nunca lo fue. Era el Habitante Loco.`,
  ], rng),
  ejecutadoLoco: (p, votos, rng) => p.rolFalso === 'acolito' ? pick([
    `La multitud arrastra a ${p.name} hasta la horca (${votos} votos). Cuando el verdugo le arranca la camisa aparece un pentagrama... y alguien se ríe: es de tinta, se corre con el sudor. Juraba ser el Acólito Satánico. No servía a nadie: era el Habitante Loco.`,
  ], rng) : p.rolFalso === 'viajero' ? pick([
    `La multitud arrastra a ${p.name} hasta la horca (${votos} votos). De su manga cae un reloj de juguete, y del bolsillo, una nota: «Soy un viajero del tiempo». Un murmullo incómodo recorre la plaza. No era un demonio, ni viajaba en el tiempo: era el Habitante Loco.`,
  ], rng) : pick([
    `La multitud arrastra a ${p.name} hasta la horca (${votos} votos). Se ríe hasta el final y grita que es ${conArticulo(p.rolFalso)}, que sin ${p.genero === 'f' ? 'ella' : 'él'} están perdidos. No hay azufre ni garras. No era un demonio... ni tenía ningún poder: era el Habitante Loco.`,
    `${votos} voces condenan a ${p.name}. Entre risas, jura una última vez que es ${conArticulo(p.rolFalso)}. Al revisar sus cosas encuentran amuletos de juguete y notas sin sentido. Nunca tuvo poderes: era el Habitante Loco.`,
  ], rng),
  ejecutadoInocente: (p, votos, rng) => pick([
    `La multitud arrastra a ${p.name} hasta la horca (${votos} votos). La soga se tensa... y no hay azufre, ni garras, ni gritos del infierno. Nadie sabe quién era, pero un demonio seguro que no.`,
    `${votos} voces condenan a ${p.name}. Muere en silencio, como muere cualquier mortal. Su secreto se va a la tumba, pero algo es seguro: no era un demonio.`,
  ], rng),
  empate: (rng) => pick([
    'Las voces se dividen y nadie se atreve a dar el primer paso. Hoy no habrá horca.',
    'El pueblo duda. La soga queda colgando vacía, meciéndose con el viento.',
  ], rng),
  nadie: () => 'Nadie levanta la mano. El miedo los paraliza. Hoy no habrá horca.',
  disparo: (c, t, rng) => pick([
    `Con la soga al cuello, ${c.name} saca una ballesta escondida bajo el abrigo. El virote atraviesa la plaza y ${t.name} cae fulminad${o(t)}. ${c.name} era el Cazador. Y ${t.name} era ${rol(t)}.`,
    `"¡No me voy solo!", grita ${c.name}, y su ballesta escupe un último virote. ${t.name} se desploma sobre el empedrado: era ${rol(t)}. El verdugo termina su trabajo: ${c.name} era el Cazador.`,
  ], rng),
  sinDisparo: (c) => `${c.name} busca su ballesta, pero la soga es más rápida. Era el Cazador, y se llevó su último virote a la tumba.`,
  ganaPueblo: () => '¡El último demonio cae y su alarido hace temblar los vitrales de la catedral! La niebla se disipa. El pueblo vence.',
  ganaDemonios: (quedan = 0) => quedan
    ? 'Los demonios ya son tantos como los vivos. Nadie puede detenerlos: la ciudad les pertenece.'
    : 'Las últimas velas se apagan. Ya no queda quién resista: la ciudad pertenece a los demonios.',
  lista,
};
