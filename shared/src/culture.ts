/**
 * Angolan Portuguese flavour for NPC chatter. Common, everyday expressions from Luanda.
 * (kamba = friend, kota / mais-velho = respectful "elder", bué = a lot / very, mambo = thing,
 * kumbu = money, bazar = leave, candengue = kid, zungueira = street vendor, xé = hey!)
 */
export const GREETINGS = [
  'Bom dia, kamba!', 'Mambo, mano?', 'Tá-se bem?', 'Então, kota, tudo fixe?', 'Boa tarde, mais-velho.',
  'Ya, tudo bem contigo?', 'Xé, há quanto tempo!', 'Então, brada, como é?',
];
export const SMALL_TALK = [
  'Hoje o calor está bué forte.', 'O candongueiro da Mutamba já passou?', 'A Marginal ao fim da tarde é outra coisa.',
  'Vou bazar para a Ilha mais logo.', 'Este mês o kumbu não chega para nada.', 'Já provaste o mufete da Dona Esperança?',
  'Ontem a festa de kuduro foi até de manhã!', 'Cuidado com o trânsito no Kinaxixi, está parado.',
  'Esse teu estilo está bué fixe!', 'A chuva vem aí, olha só essas nuvens.', 'Tou a ir ao mercado comprar peixe.',
  'O meu candengue passou de classe!', 'Domingo há semba no Largo, vens?',
];
export const ANNOYED = [
  'Epá, cuidado!', 'Xé! Estás a me ver ou quê?', 'Olha a pressa, mano!', 'Assim não dá, kamba!', 'Ai, a minha mãe!',
];
export const SCARED = ['Socorro!', 'Ai, ai, ai! Corram!', 'Polícia! Polícia!', 'Esse aí é maluco!'];
export const VENDOR_CALLS = [
  'Olha a banana, olha a fruta fresca!', 'Água fresquinha, kamba!', 'Peixe seco, peixe seco!', 'Ginguba torrada, cem kwanzas!',
];

export const FOODS = [
  { id: 'mufete', name: 'Mufete', desc: 'Peixe grelhado com feijão de óleo de palma, banana e mandioca.', heal: 45, price: 2500 },
  { id: 'funge', name: 'Funge com calulu', desc: 'Funge de bombó com calulu de peixe.', heal: 40, price: 2000 },
  { id: 'muamba', name: 'Muamba de galinha', desc: 'Galinha com óleo de palma e quiabo.', heal: 50, price: 3000 },
  { id: 'ginguba', name: 'Ginguba torrada', desc: 'Amendoim torrado da zungueira.', heal: 10, price: 200 },
  { id: 'kissangua', name: 'Kissângua', desc: 'Bebida tradicional fresca de milho.', heal: 15, price: 300 },
  { id: 'banana', name: 'Banana-pão assada', desc: 'Banana assada na brasa.', heal: 12, price: 250 },
  { id: 'peixe_grelhado', name: 'Peixe grelhado', desc: 'Carapau grelhado na brasa com jindungo.', heal: 30, price: 1500 },
  { id: 'frango', name: 'Frango grelhado', desc: 'Meio frango de churrasco de rua.', heal: 35, price: 2000 },
  { id: 'coco', name: 'Água de coco', desc: 'Coco fresco aberto à catanada.', heal: 8, price: 300 },
  { id: 'agua', name: 'Água fresca', desc: 'Saquinho de água gelada.', heal: 4, price: 50 },
  { id: 'manga', name: 'Manga', desc: 'Manga madura do Bengo.', heal: 10, price: 300 },
  { id: 'jantar', name: 'Jantar feito em casa', desc: 'Funge, feijão e peixe cozinhados por ti.', heal: 60, price: 0 },
] as const;
export type FoodId = typeof FOODS[number]['id'];

/** Non-food items you can carry. */
export const ITEMS: { id: string; name: string; desc: string }[] = [
  { id: 'saldo', name: 'Saldo de telemóvel', desc: 'Recarga de Kz 500 para o telemóvel.' },
  { id: 'mantimentos', name: 'Mantimentos', desc: 'Fuba, feijão, óleo de palma e peixe seco — para cozinhar em casa.' },
  { id: 'botija', name: 'Botija de gás', desc: 'Gás para o fogão de casa.' },
  { id: 'peixe_fresco', name: 'Peixe fresco', desc: 'Pescado por ti na Ilha. Cozinha-o em casa ou vende-o.' },
];
export const itemName = (id: string) => FOODS.find(f => f.id === id)?.name ?? ITEMS.find(i => i.id === id)?.name ?? id;

export const pick = <T>(arr: readonly T[], rand: () => number = Math.random): T => arr[Math.floor(rand() * arr.length)];
