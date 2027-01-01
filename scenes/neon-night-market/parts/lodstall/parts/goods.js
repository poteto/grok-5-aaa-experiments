const GW = 14;
const RANGE = { lo: [-1.34, 0.49, -4.63], hi: [-0.76, 0.93, -3.26] };
const BURNERS = [
  [-1.05, 0.93, -3.6],
  [-1.04, 0.93, -4.3],
];
const CAMS = [
  [[0.68, 1.78, -2.71], [-1.26, 1.2, -3.58], 0.434, 2.0],
  [[2, 1.5, -2.2], [-1.45, 1.3, -3.6], 0.4, 1.3],
  [[-1.5, 1.4, -0.9], [-1.5, 0.95, -3.6], 0.75, 1.0],
];

const VIS =
  '0002220!11.lp!4.h0!21.djjjfbb0hhh8000lpssph0!21.djmjjhhbhkh8000lp!4.h0!21.djjmjkjbhhhaa0!31.jjjmjb00aca0!33.jjj000aaa0!33.fff0!85.5550!39.5550!39.67770!37.il!4.0!37.lpppl0!37.lrrrl0!37.lrrr0!38.jrrr0!38.f!4.0!410.2220!11.lp!4.h0!21.djjjfbb0hhh8000lprpph0!21.dj!4.hhbhhh8000lp!4.h0!21.dj!6.bhhhaa0!31.j!5.b00aaa0!33.jjj770aaa0!33.fffjjmmml0!35.bjjqqql0!35.bjjqqqn0!35.afmtttn0!35.amntttn0!35.apptttd0!35.aqqqpo0!36.juuuro0!36.juuur30!36.luuur0!37.lttti0!37.lllk0!38.lll0!39.lllg0!38.lllh0!38.lllh0!38.iiih0!164.ccc0!6.9ooom0!28.ccc0!6.9ooom0!28.ccc0!6.9ooom0!28.3330!39.4440!31.8850!5.aaa0!31.8850!5.hjjmmml0!27.8850!5.ijmqqql0!27.8850!5.ijpstsn0!35.iit!4.n0!35.imttwtn0!35.kqt!4.h0!35.krsrrrh0!35.quuurrh0!35.quxur30!36.quwur0!37.ptttm0!37.pppmm0!37.lnlb0!38.lolg0!38.lolh0!38.lllh0!38.iiih0!164.ccc0003330jkkk0!28.cfc0003330jkkk0!28.ccc0003330jkkk0!28.333lll0!36.454qqq0!28.88520!4.aaaqqqo0!27.abbb0!4.hjjq!4.0!27.b!4.0!4.ikjqrrr0!27.8bbb0!4.ilptttr0!35.nnttvtr0!35.rrtwutn0!35.t!6.h0!35.tu!4.rh0!35.tuuurrh0!35.quuuq30!36.quuuq0!37.ptttq0!37.ppqqq0!36.4o!4.h0!36.4ooohh0!36.4oooh0!38.nnnh0!38.iiih0!164.ccc000338d!4.c20!27.ccc000gggd!4.c20!27.ccc000gggd!4.c20!27.333lllggg0!33.555rrr0!28.88520!4.aaartrr0!27.abbb3000hhhrsss0!27.8bdb3000iiisuuu0!27.8bbb3008iiqtuuu0!29.33300lnnttwuu0!34.rrrt!4.i0!34.rtuuttrh0!34.rtwwvsrh0!34.rtvxvrrh0!34.mqvxvq0!36.mquwuq0!36.9puuuq0!36.cqsssq0!36.hq!4.h0!36.hqrqhh0!36.hpqpg0!37.2nnng0!38.fggg0!30.aaa70!38.aaa70!38.aaa70!51.9ghj!4.hc20!29.fffnnnj!4.hc20!29.fffnnnj!4.hc20!29.fllnnng0!33.eeerrr0!28.77420!4.eeerurr0!27.8eee9000eeeruus0!27.8eee90!6.suvu0!27.8eee9008cgstvxu0!29.33300lnnvvwuu0!34.rrswwwti0!34.vvvwwwo0!35.vvvwww0!36.vvvyvj0!36.ttvvvj0!36.ttuxuq0!36.jnuvuq0!36.hquuuq0!36.hqtqqh0!36.hqsqhh0!36.hpppd0!37.hnnn0!39.ddd0!31.bccca0!37.bdcca0!37.bccca0!50.9lllkkkjcc0!29.fffnnnlmmkjcc0!27.fgllmnqnlkkkjcc0!27.fgllmnnng0!25.aaa0!5.fgmrrrmh0!26.aaa0!5.egmr!4.0!27.aeee9000eemrsss0!28.ehe90!5.svvvu0!11.jjji0!13.eee9008ffuvvvu0!11.jjji0!14.33300lpqv!4.u0!11.jjji0!18.hrrswywt0!34.tvvvwzwk0!34.tvyvwww0!35.tvwwvv0!36.ouwvvv0!36.mttuuuk0!35.2oruxuk0!36.mruuuk0!36.q!5.90!36.q!4.f0!37.qqqp0!38.kmmm0!73.d!4.c70!36.defdc70!36.d!4.c70!47.hhhlllkkkjig80!27.afhhnnommnmjig80!26.fgn!6.lkkkjig80!18.5550!5.finoopnn0!26.hhh0!5.fgnooomh0!11.hiii0!11.hhh0!4.iiirrrqj0!12.hiii0!11.hhhe900iiitvvvs0!12.hiii0!11.aeee900iiiuvvvs0!11.j!4.ib660!9.eee9005fpuvyvs0!11.jmlmmme60!10.22200esuvxvvh0!11.km!5.e60!14.iqsuwwwq0!12.km!5.e0!15.tvvvwww0!13.kmmm0!18.twvvwww0!35.tvxvtp0!36.suuutp0!36.rttuuu0!36.ppsuxu0!36.6msuuu0!37.q!4.o0!37.qtqk0!38.qqqk0!38.kkki0!73.d!5.b0!36.gfffdb0!36.d!5.b0!41.ddda84kkklllkkkji!4.0!22.dddahhkkklllkkmljiii0!22.dddflnnnmmllkkkji!4.0!17.5550!5.flnqnmmh0!11.7!4.0!11.hhh0!5.flnonmmh0!11.mmml50!10.hkh000biilrrrqj0!12.mmmlhhhf0!7.hhh000billtvvvs0!12.mmmlhhhgg0!6.dda000biimuwyvs0!11.j!4.impppme0!11.88fuuxvvs0!11.jlnooopppme0!11.8esuuxvv0!12.kmoopopppme0!11.insvxuuh0!12.knpo!5.l0!13.tttvuut0!13.kmmmlekkk0!13.tvuussm0!35.tvuusp0!36.suuuqp0!36.rssuuu0!36.ppsvuu0!36.cpsuuu0!36.aq!4.o0!36.2qqqk0!38.qqqk0!38.kkk0!33.5dddc0!36.d!5.c0!36.effgec0!36.d!5.b0!41.jjjghhk!4.jjkklllkki0!22.jjjghhknnmmlkkl!5.i0!18.7775jjjklnnnmkjjkklllkki0!17.58885dddklnnnjj0!12.gkkk0!11.hhh85dddklnnnff0!12.mmmlg0!10.jhh80ggiklrrrq0!13.mpolhlll0!7.hhh00ggikltvvv0!13.mmmliqqqof0!5.dda00ggiktuvvv0!12.fjjooqqrrrh0!10.gggmwwxvv0!12.flpq!4.srrh0!10.gggswxwur0!12.kmpqrqr!4.h0!10.iinuwwwu0!13.kmpqqqool0!12.lssuuvuq0!13.kmmmlekkk0!12.lssuuus0!35.lsssrpp0!35.lsssrpp0!35.krrsssn0!35.jprsvs0!36.ffrsts0!37.brrrq0!37.bmmmj0!115.8ddeee50!35.dddgfe50!35.ggfeee50!35.d!5.b0!38.gggjjjiiik!4.jjkkl!6.0!19.gggjmjjjkkmmlmmlnnonnll0!18.7gggjjjklllkkkjjkkl!6.0!17.5e!4.fffknlljjj0!12.gmmm0!11.ggeeefffknllfff0!12.mmnmg0!10.ggeeegggknllf0!14.mnooolll0!7.gg990gjgknooo0!14.mo!4.qqqof0!5.dd900gjgktuuu0!14.kpppqqtrrh0!10.gigqwwwu0!13.2kpqrqtturh0!10.gggrwzwu0!13.2kpstr!5.h0!10.iinuwxwt0!13.2kpqqqool0!12.lppuxuu0!15.klllekkk0!12.lppuuus0!35.lpppi0!37.lpppj0!37.kppsss0!36.jorsss0!36.ffruss0!37.brrrq0!37.bmmmf0!115.dddeee50!35.ddgghe50!35.fddeee50!35.dddc90!38.agggj!4.iij!6.kkllmmml0!18.agjgj!4.lkkjmlmmmnno!4.l0!18.agggjjjkmkj!6.kkllmmml0!17.5eehehihknkhhh0!13.gmmm0!11.5eghefhhkmkgcc0!13.hmpmg0!10.5e!4.giikmkd0!15.hnooolll0!7.39990giikmkd0!15.hoqroqqqof0!9.2giikttt0!15.kprpqqrrrh0!9.2ghhqwww0!15.kpsqqqrrrh0!9.2gggrwww0!15.kpq!4.rrrh0!10.iiiuwww0!15.ipqqqoo0!13.lllu!4.0!15.fiii0!16.llluuur0!35.l!4.0!38.l!4.0!38.klnnnf0!36.jjrrrf0!36.ffrrrf0!37.brrr0!38.bmmm0!83.4440!30.de!5.8004440!30.eggghe8004440!30.de!5.80!35.cca0!40.agggfjjjiij!6.kkllmmml0!18.aghgflmlkkjmllmmmnnoopnl0!18.aghgflllkkj!6.kkllmmml0!17.5e!4.flllkk0!16.dmmm0!11.5e!4.fk!5.0!16.dmmmf0!10.5e!4.dkkkjj0!16.dnoooddc0!7.39990dllljj0!16.do!4.ddc0!11.3ellljja0!15.kpppohdc0!11.dellq!4.0!15.kpppmh60!12.dekkrrrq0!15.kpppmh60!12.d!4.rrrq0!15.illlhb60!13.bbbrrr0!36.cccnnn0!36.ccc0!39.ccc70!38.cclll0!37.cclll0!37.88lll0!39.lll0!39.ggg0!78.25!7.0!30.defffea555650!30.gehfhea5!5.0!30.defffea0!35.8820!40.aeeedjjjiij!4.k!4.llmmmk0!18.aeeedlmljkl!4.mmmnnoopnk0!18.aeeedloliij!4.k!4.llmmmk0!18.9eeedlml990!31.39bbbclnlaa0!31.39!4.dlnlaa0!31.3!4.0dlnlaa0!35.9elol990!35.fflnlee0!35.fgkkkee0!35.f!5.ee0!455.25!7.0!30.defffea678850!30.fggigea5!5.0!30.defffea0!35.2220!39.c!4.ghjjji!5.jk!4.llmmmk0!17.c!4.ghllljkklkllnlnnoopnk0!17.c!4.ghloli!5.jk!4.llmmmk0!17.99900elml0fffddd0!26.aa800bloldfffeee0!26.aa800blolf!4.eee0!14.2220!9.aa800clolfff9eee0!14.2220!9.88809glolfff8ccc70!13.2220!13.fglnleee899970!29.fhkkk8!4.99970!29.f!5.0!168.6660!39.6660!39.6660!39.3330!160.25!7.0!30.ddfffea5!5.0!30.egfggea5!5.0!30.ddfffea0!35.2220!39.c!4.ghi!8.jk!4.llmmmk550!15.cffdgjllljkkljkmmmnnoopnk880!15.c!4.ghllli!5.jk!4.llmmmk8hhh80!12.aaa00elllf!4.ggg3eee750088hhhc0!12.aba00blllffifiii0eee05eeeghhhc0!12.daa00blllfgffjjj0!5.5eeegjjjckllle0!7.aa900clllfifcjjmooonmaeeellljinpppkk0!6.88809glllfhffjktvw!4.vigilllklnpppkk0!10.fgllleeffgktvw!4.vooommmklnpppkk0!10.fgkkkaefhmotvw!4.vqqonnnklmpppie0!10.f!5.aeehmoouvwwwvqqonnnjig0!19.9acehmooonmnq!4.mnnn0!22.9jjj770!36.5mmm0!38.5mmm0!39.mmm0!39.mmm0!39.ddd0!198.dde!4.a0!35.fgfhhea0!35.dde!4.a0!35.770!40.c!4.ghhhgi!5.jjjkkllmmmk550!15.cdccghhijilkljllmknnmmonk880!15.c!4.ghhhgi!5.jjjkkllmmmkiiih80!12.aba66eiiif!4.ggg5ehe85008iikhg0!12.bda66biiigigfiji5eeegggeeiiihgbb0!10.aca00biiigggfjlj5788ggiiigjjjgkllle0!7.aa900ciiigggcjmps!4.mgiiillmjinppplk0!6.88800ghhhf!4.jktvw!4.vnnnlolllnqspnmk0!10.ghhheefihktwyzzyvsssmnmooqqsrrrqqi0!8.ggghhhjkrttvxyzyvuusnpnppqqqrrrqqi0!8.555j!4.krttuvwwwvuusnqnppqqqrrrqqi0!11.kkkjkrtttsttu!4.qnnnpppjpppm0!14.kkkjeeec0!11.lll20!19.kmmmeeec0!33.2jmpm3330!34.2jmpm0!37.2dmmm0!37.2clll0!38.chhh0!156.de!5.a0!35.efghgea0!35.de!5.a0!35.880!40.aaa9cefggi!6.jjk!4.lllk550!15.adaacefggi!6.jjk!4.lllk880!15.aaa9cefggi!6.jjk!4.lllkiiih80!12.aaa688cccfffcggg5eee8fff8ilijjj60!10.aaa666cfcghgciii5eeegiiieimmmjjh20!9.aaa000cccgjg8jjj5798gjiiigmmmjkooof0!7.999000bbbgggcjjps!4.mijljlmmminppplk0!6.550!4.bbdddffjktvw!4.vnnnlmmmlnpppnmk0!13.ddeffgktvw!4.v!4.ssmooqqqttwwwq0!11.hhhjkruuvw!4.v!4.ssoprqtqtuwwwq0!11.jkjjmruwvvwwwxxvvssopsqqqttwwwq0!11.kmkjlru!4.ttuvvvrnoop!5.sssg70!12.kmkjlmmm0!10.l!4.20!19.kmmmlmmm0!33.2kmmmhhh20!33.2kmom0!37.2kmom0!37.2clll0!38.ckkk0!38.5550!115.de!5.a0!35.dghehea0!35.de!5.a0!35.ddc0!39.aaa876500aaa88777620!23.aaa876520bbb88777620!23.aaa876640bbb88777620!6.iii950!12.443666ccceee5!5.0888fff0iiijjj60!12.3666cccggg06665788giii6im!4.jh20!9.220!4.cccggg06665788giliigmpmlkooof0!7.220!4.777ggg26eps!4.kijjjlmpmkiorolj0!6.220!6.eeea22eps!4.k0nnnlommhhoponmk0!13.ege3cimrs!4.k8vvvssmooqqqttwwwq0!11.hhhjkru!5.tuwwyvvsrrpqqqtwwzwq0!11.j!4.kruxxvwtuwywvssrrpqqstvwwwq0!11.kkkjlru!5.tuwwwrnrrrp!4.sssk70!12.kkkjlrrr0!10.rrrl20!19.llmjlrrr0!10.ddd0!20.2lmlljjjb0!33.2lnll0!37.2llol0!37.2jlnl0!38.jkkk0!38.ddd80!39.99940!38.99940!29.de!5.a0099940!29.defhgea0!35.fe!5.a0!35.ddc0!86.2220!38.2!4.0!18.99920!16.2!4.0!12.7fff00dgjjj60!14.2!4.0!12.7iii60mmmjjh20!29.7iiibgmmmjjooof0!15.5aaa0!8.2ijjjlmmmiiooof0!15.eeea0!10.mmmlmmmhhooof220!13.eheacimsssf00cvvvssm!6.ttwwwq0!11.fffdiruuvvvtqxxxvusrrmmppttwwwq0!11.fffgiruuvxvtqxzxvtsurmnpqtuwwwq0!11.f!4.lruuvvvtqxxxttrurkkppsssk70!12.llljlrur0!10.rrr0!21.mnmjlrrr0!10.ddd0!21.momj!4.b0!34.moml0!38.llnl0!38.jmll0!38.jkkk0!38.kkkg0!38.k!4.g90!36.k!4.g90!29.defff800kkkg90!28.ddfggf80!35.feefff80!35.ddc60!232.9990!39.9990!21.5ddd0!10.iiihhe90!21.hhhe0!10.mmmhhe40!21.hhhecims!4.dbmuuurtttppllqqsssj0!11.hhhggrrsvwwwx!4.u!5.qpnorrsssj0!12.g!4.rusvywwxxzxwtuuuqpnorrsssj0!11.cg!4.rtrvwwwx!4.ttuuuqknorrrk70!12.lllgjrtr0!9.hsssl0!20.momfjrrr0!10.nnn0!21.momijjjb0!34.mmml0!38.llnl0!38.jmll0!38.jkkk0!38.kkkii0!37.knllic0!36.klnlic0!28.7ddfffb47lllgc0!28.cdffifb40!34.dddfffb40!34.ccb60!298.5ddd00jjjgb000ddd0!25.hhhe09jjjgbhhhjnnn0!24.hkheccnssvvvrpuuust!4.pl!4.j0!14.hhiiirrsvwwwx!4.utuwutpmlllj0!14.2ijjjrrsvwzyyzxxutuxutpl!4.j0!14.iijjjrrrvwwwx!4.ttuvutiijjj0!15.llljjqqq0!9.hsssn0!20.momjjqqq0!10.nnn0!21.mnmjggca0!34.mnmlg70!36.klol70!37.jlnl0!38.jkkk80!37.kllli80!36.knllidba50!30.abeklolidca50!25.9ddf!5.glllgdca50!25.bdfghfffg!4.fcc70!26.bedf!5.c920!31.bbb60!298.5ddd00jjjgb0!31.hhhe09jmjgbhhh8ooo0!24.hhhebhnnsvvvrprrsst!4.plja0!16.hhi!4.pqswywxxxssvuwwtplja0!16.2iklljppswwwxxxsssuuwtplja0!16.iilkmjppswwwxxxsjkuuut0!20.lllkmjgb0!9.hsssn0!20.lnljjjg0!11.nnn0!21.lmljgg20!35.klmlg70!36.klll70!37.flll0!36.44ikkkcccb5ps!9.0!21.cdklmlihhpqrs!9.0!21.cfklolihipqrs!9.0!20.acfklmlihipqrrrqqpnnl0!16.9ddeefffglllhhiiigec0!22.bddfghifg!4.fcc70!26.bddeefffc920!31.bbb50!304.jjjgb0!32.ddd09jjjgbkkkiooo0!25.dddbhnnsvvvsssrsst!4.f0!20.hi!4.nnsvvvts!5.t!4.f0!19.2iijjjnnsvvvts!5.t!4.f0!19.iiijjjhiortttsssjhqttt0!20.kkkjjj0!12.hnnn0!20.kkkjjj0!36.kkkjgg0!36.kkkjg70!36.hjjj70!37.4ddd0!35.2444jjjcccb5ps!7.tuuuqk0!12.57889cddlllhhhpqrsvvstvuvuuuqk0!12.57889cfglllijjpstutts!4.tuuuqk0!12.5788acfilllikjpqrrrqqpnnl8880!13.9acdefffgjjjhhiiigec0!22.9acdefffg!4.fcc70!26.9acdefffc920!31.440!350.hop!4.o!4.0!28.9hhissst!6.p0oooe0!22.cchhisvutvvtutp0oooe0!22.cchhissstttvttp0oooe0!22.ccc05oopppsssj0!28.ccc0!39.ccc0!39.7770!39.3330!117.24!4.aacccb5ps!7.tuuuqk0!12.57889cdddggghhpqrs!7.uwxuqk0!12.579abcfggh!4.ipqrs!7.tuuuqk0!12.57889cfggh!4.ipqrrrqqpnnl8880!18.3bfggh!4.iiigec0!27.3bbb8aaa0!423.hop!4.olll0!28.7ffissst!6.p0!28.7ffissvvwtvwtp0!28.7ffissst!6.p0!32.77pppsssj0!274.2220!16.rtuuuqk0!12.57889990388840!10.rtuuuqk0!12.57889990388843330!7.rtuuuqk0!12.57889990388843330!9.8880!27.3330!461.hop!4.ok50!33.jsst!6.o0!32.jsst!6.o0!32.jsst!6.o0!34.fff0!961.267eee0!36.269eee0!36.267eee0!650.';

const K = {
  POT: 0,
  LID: 1,
  TIN: 2,
  SHEET: 3,
  TOP: 4,
  FRAME: 5,
  TOOL: 6,
  IRON: 7,
  CAP: 8,
  BOWL: 9,
  CROCK: 10,
  GLASS: 11,
  BOTTLE: 12,
  CRATE: 13,
  LABEL: 14,
  CARD: 15,
  PACK: 16,
  SAUSAGE: 17,
  CHILLI: 18,
  BULB: 19,
  MEAT: 20,
  ROOT: 21,
  SAUCE: 22,
  GRAIN: 23,
  TERRY: 24,
  CLOTH: 25,
  SACK: 26,
  ROPE: 27,
  HOSE: 28,
  ENAMEL: 29,
  CURED: 30,
  RIM: 31,
};
const KNAME = Object.fromEntries(Object.entries(K).map(([k, v]) => [v, k.toLowerCase()]));

const P_ = {
  0: [0.002, 0.014, 0.4, 0.6, 0, 1.4],
  1: [0.0022, 0.008, 0.35, 0.6, 0, 1.4],
  2: [0.0016, 0.012, 0.4, 0.6, 0, 1.4],
  3: [0.003, 0.01, 0.3, 0.3, 0, 1.4],
  4: [0.004, 0.005, 0.2, 0.3, 0.01, 1.4],
  5: [0.003, 0.005, 0.25, 0.5, 0.01, 1.4],
  6: [0.002, 0.003, 0.3, 0.5, 0.005, 1.4],
  7: [0.002, 0.005, 0.4, 0.4, 0.008, 1.4],
  8: [0.001, 0.003, 0.5, 0.6, 0, 1.4],
  9: [0.0018, 0.01, 0.45, 0.7, 0, 1.5],
  10: [0.0018, 0.008, 0.45, 0.7, 0, 1.4],
  11: [0.002, 0.003, 0.25, 0.6, 0, 1.4],
  12: [0.0018, 0.01, 0.4, 0.7, 0, 1.4],
  13: [0.003, 0.006, 0.25, 0.4, 0.005, 1.4],
  14: [0.0012, 0.01, 0.5, 0.6, 0, 1.4],
  15: [0.0016, 0.014, 0.45, 0.5, 0, 1.4],
  16: [0.0016, 0.005, 0.4, 0.6, 0, 1.4],
  17: [0.0012, 0.01, 0.55, 0.8, 0, 1.4],
  18: [0.0014, 0.02, 0.55, 0.8, 0, 1.4],
  19: [0.0014, 0.007, 0.5, 0.8, 0, 1.5],
  20: [0.001, 0.004, 0.5, 0.6, 0, 1.5],
  21: [0.002, 0.006, 0.35, 0.8, 0, 1.4],
  22: [0.0012, 0.004, 0.45, 0.6, 0, 1.4],
  23: [0.0012, 0.005, 0.4, 0.6, 0, 1.4],
  24: [0.0016, 0.014, 0.45, 0.7, 0, 1.5],
  25: [0.0022, 0.016, 0.4, 0.7, 0, 1.5],
  26: [0.0025, 0.012, 0.4, 0.7, 0, 1.5],
  27: [0.001, 0.004, 0.45, 0.8, 0, 1.5],
  28: [0.002, 0.003, 0.3, 0.7, 0, 1.4],
  29: [0.0016, 0.008, 0.4, 0.6, 0, 1.4],
  30: [0.0018, 0.01, 0.45, 0.8, 0, 1.5],
  31: [0.0015, 0.01, 0.4, 0.6, 0, 1.4],
};

const BOOST = {
  0: 1.5,
  2: 1.5,
  24: 1.5,
  25: 1.5,
  8: 2.5,
  9: 1.5,
  10: 1.5,
  12: 2.5,
  14: 2.5,
  15: 1.5,
  17: 5,
  18: 5,
  19: 2,
  26: 2,
  20: 2.5,
  22: 2.5,
  23: 2,
  27: 2,
  29: 1.5,
  30: 3,
  13: 0.6,
  3: 0.8,
  21: 0.7,
};

const CAP_ = {
  0: 90000,
  1: 30000,
  2: 40000,
  3: 60000,
  4: 20000,
  5: 8000,
  6: 4000,
  7: 8000,
  8: 14000,
  9: 40000,
  10: 45000,
  11: 10000,
  12: 24000,
  13: 6000,
  14: 10000,
  15: 7000,
  16: 8000,
  17: 16000,
  18: 6000,
  19: 8000,
  20: 24000,
  21: 3000,
  22: 12000,
  23: 10000,
  24: 45000,
  25: 32000,
  26: 30000,
  27: 10000,
  28: 6000,
  29: 30000,
  30: 12000,
};
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hash3 = (p) => {
  const s = Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const inBox = (p, B, pad = 0) =>
  p[0] >= B.lo[0] - pad &&
  p[0] <= B.hi[0] + pad &&
  p[1] >= B.lo[1] - pad &&
  p[1] <= B.hi[1] + pad &&
  p[2] >= B.lo[2] - pad &&
  p[2] <= B.hi[2] + pad;

function visGrid() {
  const g = new Uint8Array(28 * 26 * 42);
  let o = 0;
  for (let i = 0; i < VIS.length && o < g.length; i++) {
    const v = parseInt(VIS[i], 36);
    if (VIS[i + 1] === '!') {
      const e = VIS.indexOf('.', i);
      const n = +VIS.slice(i + 2, e);
      g.fill(v, o, o + n);
      o += n;
      i = e;
    } else g[o++] = v;
  }
  return g;
}
const VIEWS = CAMS.map(([e, t, f, w]) => {
  const d = nrm3(sub3(t, e)),
    r = nrm3(crs3(d, [0, 1, 0]));
  return { e, d, r, u: crs3(r, d), k: Math.tan(f / 2), w };
});

function split(S, tris, fam) {
  const { F, I, U } = S,
    n = tris.length;
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (i) => {
    while (par[i] !== i) {
      par[i] = par[par[i]];
      i = par[i];
    }
    return i;
  };
  let cap = 1;
  while (cap < n * 2) cap <<= 1;
  const kx = new Int32Array(cap),
    ky = new Int32Array(cap),
    kz = new Int32Array(cap),
    hv = new Int32Array(cap).fill(-1),
    mask = cap - 1;
  let vmin = 2e9,
    vmax = 0;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const v = I[tris[i] * 3 + k];
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
    }
  const vm = new Int32Array(Math.max(0, vmax - vmin + 1)).fill(-1);
  for (let i = 0; i < n; i++) {
    const t = tris[i] * 3,
      f = fam[U[I[t] * GW + 6] >>> 24];
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      let j = vm[v - vmin];
      if (j < 0) {
        const o = v * GW,
          x = Math.round(F[o] * 2500),
          y = Math.round(F[o + 1] * 2500) * 16 + f,
          z = Math.round(F[o + 2] * 2500);
        let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
        h = (h ^ (h >>> 13)) & mask;
        while (hv[h] >= 0 && (kx[h] !== x || ky[h] !== y || kz[h] !== z)) h = (h + 1) & mask;
        if (hv[h] < 0) {
          kx[h] = x;
          ky[h] = y;
          kz[h] = z;
          hv[h] = j = i;
        } else j = hv[h];
        vm[v - vmin] = j;
      }
      if (j !== i) {
        const a = find(i),
          b = find(j);
        if (a !== b) par[a] = b;
      }
    }
  }
  const slot = new Int32Array(n).fill(-1),
    out = [];
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let s = slot[r];
    if (s < 0) {
      s = slot[r] = out.length;
      out.push({ tris: [] });
    }
    out[s].tris.push(tris[i]);
  }
  return out;
}

function measure(S, P) {
  const { F, I, U } = S,
    T = P.tris,
    n = T.length;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9,
    u0 = 1e9,
    v0 = 1e9,
    u1 = -1e9,
    v1 = -1e9,
    area = 0,
    cx = 0,
    cy = 0,
    cz = 0,
    sway = 0;
  for (let i = 0; i < n; i++) {
    const t = T[i] * 3,
      a = I[t] * GW,
      b = I[t + 1] * GW,
      c = I[t + 2] * GW;
    for (let k = 0; k < 3; k++) {
      const o = I[t + k] * GW,
        x = F[o],
        y = F[o + 1],
        z = F[o + 2],
        u = F[o + 4],
        v = F[o + 5];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
      const s = (U[o + 8] >>> 8) & 255;
      if (s > sway) sway = s;
    }
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    const ar = 0.5 * Math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2);
    area += ar;
    cx += (ar * (F[a] + F[b] + F[c])) / 3;
    cy += (ar * (F[a + 1] + F[b + 1] + F[c + 1])) / 3;
    cz += (ar * (F[a + 2] + F[b + 2] + F[c + 2])) / 3;
  }
  P.lo = [x0, y0, z0];
  P.hi = [x1, y1, z1];
  P.size = [x1 - x0, y1 - y0, z1 - z0];
  P.c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  P.uv = [u0, v0, u1, v1];
  P.area = area;
  P.sway = sway / 255;
  P.g = area > 0 ? [cx / area, cy / area, cz / area] : P.c;
  const v = I[T[0] * 3];
  P.mat = U[v * GW + 6] >>> 24;
  P.aux = F[v * GW + 9];
  P.seed = ((U[v * GW + 8] >>> 16) & 255) / 255;
  P.loose = S.loose(T[0]);
  P.max = Math.max(...P.size);
  P.edge = Math.sqrt((area / Math.max(1, n)) * 2.3);
  return P;
}

function shape(S, P) {
  const { F, I, U } = S,
    T = P.tris,
    n = T.length,
    N = Math.min(n, 120),
    Q = 2500;
  const pts = new Float64Array(N * 7);
  let np = 0;
  let m0 = 0,
    m1 = 0,
    m2 = 0,
    m3 = 0,
    c0 = 0,
    c1 = 0,
    c2 = 0,
    aux = 0,
    su = 0,
    sv = 0,
    sc = 0,
    up = 0,
    wsum = 0,
    nx = 0,
    ny = 0,
    nz = 0;
  let C0 = 0,
    C1 = 0,
    C2 = 0,
    C3 = 0,
    C4 = 0,
    C5 = 0,
    rmax = 0,
    rad = 0,
    rw = 0,
    sect = 0,
    jit = 7;
  const gx = P.g[0],
    gy = P.g[1],
    gz = P.g[2];
  for (let s = 0; s < N; s++) {
    jit = (Math.imul(jit, 1103515245) + 12345) & 0x7fffffff;
    const i = n <= N ? s : Math.min(n - 1, Math.floor(((s + (jit % Q) / Q) * n) / N));
    const t = T[i] * 3,
      a = I[t] * GW,
      b = I[t + 1] * GW,
      c = I[t + 2] * GW;
    const ax = F[a],
      ay = F[a + 1],
      az = F[a + 2];
    const e1x = F[b] - ax,
      e1y = F[b + 1] - ay,
      e1z = F[b + 2] - az,
      e2x = F[c] - ax,
      e2y = F[c + 1] - ay,
      e2z = F[c + 2] - az;
    let X = e1y * e2z - e1z * e2y,
      Y = e1z * e2x - e1x * e2z,
      Z = e1x * e2y - e1y * e2x;
    const l = Math.sqrt(X * X + Y * Y + Z * Z);
    if (l < 1e-12) continue;
    const px = ax + (e1x + e2x) / 3,
      py = ay + (e1y + e2y) / 3,
      pz = az + (e1z + e2z) / 3;
    wsum += l;
    up += Math.abs(Y);
    nx += X;
    ny += Y;
    nz += Z;
    X /= l;
    Y /= l;
    Z /= l;
    const o = np++ * 7;
    pts[o] = px - gx;
    pts[o + 1] = py - gy;
    pts[o + 2] = pz - gz;
    const dx = px - gx,
      dy = py - gy,
      dz = pz - gz;
    C0 += l * dx * dx;
    C1 += l * dx * dy;
    C2 += l * dx * dz;
    C3 += l * dy * dy;
    C4 += l * dy * dz;
    C5 += l * dz * dz;
    const w = U[a + 7],
      cw = U[a + 6];
    m0 += w & 255;
    m1 += (w >>> 8) & 255;
    m2 += (w >>> 16) & 255;
    m3 += w >>> 24;
    c0 += (cw & 255) ** 2;
    c1 += ((cw >>> 8) & 255) ** 2;
    c2 += ((cw >>> 16) & 255) ** 2;
    aux += F[a + 9];
    const rx = px - P.c[0],
      rz = pz - P.c[2],
      r = Math.sqrt(rx * rx + rz * rz),
      hn = Math.sqrt(X * X + Z * Z);
    const rr = Math.sqrt((ax - P.c[0]) ** 2 + (az - P.c[2]) ** 2);
    if (rr > rmax) rmax = rr;
    if (r > 1e-4) {
      sect |= 1 << Math.min(11, ((Math.atan2(rz, rx) / 6.2832 + 0.5) * 12) | 0);
      if (hn > 0.5) {
        rad += (l * Math.abs(rx * X + rz * Z)) / (r * hn);
        rw += l;
      }
    }
    if (s < 40) {
      const du1 = F[b + 4] - F[a + 4],
        dv1 = F[b + 5] - F[a + 5],
        du2 = F[c + 4] - F[a + 4],
        dv2 = F[c + 5] - F[a + 5],
        det = du1 * dv2 - du2 * dv1;
      if (Math.abs(det) > 1e-12) {
        const id = 1 / det;
        const tx = (e1x * dv2 - e2x * dv1) * id,
          ty = (e1y * dv2 - e2y * dv1) * id,
          tz = (e1z * dv2 - e2z * dv1) * id;
        const bx = (e2x * du1 - e1x * du2) * id,
          by = (e2y * du1 - e1y * du2) * id,
          bz = (e2z * du1 - e1z * du2) * id;
        su += l * Math.sqrt(tx * tx + ty * ty + tz * tz);
        sv += l * Math.sqrt(bx * bx + by * by + bz * bz);
        sc += l;
      }
    }
  }
  const cnt = np || 1;
  wsum = wsum || 1;
  P.m = [m0, m1, m2, m3].map((x) => x / 255 / cnt);
  P.col = [c0, c1, c2].map((x) => x / 65025 / cnt);
  P.auxm = aux / cnt;
  P.up = up / wsum;
  P.su = sc ? su / sc : 1;
  P.sv = sc ? sv / sc : 1;
  P.flatN = Math.sqrt(nx * nx + ny * ny + nz * nz) / wsum;
  P.ny = ny / wsum;
  const mul = (v) => [
    C0 * v[0] + C1 * v[1] + C2 * v[2],
    C1 * v[0] + C3 * v[1] + C4 * v[2],
    C2 * v[0] + C4 * v[1] + C5 * v[2],
  ];
  let a1 = nrm3([1, 0.7, 0.4]);
  for (let i = 0; i < 10; i++) a1 = nrm3(mul(a1));
  let a2 = nrm3(crs3(a1, Math.abs(a1[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  for (let i = 0; i < 10; i++) {
    const w = mul(a2),
      d = dot3(w, a1);
    const r = [w[0] - a1[0] * d, w[1] - a1[1] * d, w[2] - a1[2] * d];
    if (Math.hypot(...r) < 1e-16) break;
    a2 = nrm3(r);
  }
  P.ax = [a1, a2, crs3(a1, a2)];
  P.ext = P.ax.map((A) => {
    let lo = 1e9,
      hi = -1e9;
    for (let i = 0; i < np; i++) {
      const d = pts[i * 7] * A[0] + pts[i * 7 + 1] * A[1] + pts[i * 7 + 2] * A[2];
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    return np ? hi - lo : 0;
  });
  let cv = 0;
  for (let i = 0; i < 12; i++) cv += (sect >> i) & 1;
  P.cover = cv / 12;
  const asp = Math.min(P.size[0], P.size[2]) / Math.max(1e-6, Math.max(P.size[0], P.size[2]));
  P.R = Math.max(P.size[0], P.size[2]) / 2;
  P.round = asp > 0.86 && P.cover > 0.7 && (rw < wsum * 0.15 || rad / rw > 0.94) && rmax < P.R * 1.1;
  return P;
}

function substrate(u, v, aux) {
  const x = u * 4096,
    y = v * 4096;
  if (y < 1536) return aux >= 0.4 ? 7 : 6;
  if (y < 1920) return 0;
  if (y < 2432) {
    const ci = Math.floor(x / 256) + (y >= 2176 ? 16 : 0);
    return ci < 8 || ci >= 26 ? 5 : ci < 14 ? 2 : ci < 20 ? 3 : 4;
  }
  if (y < 2688) return x < 2560 ? 1 : 0;
  if (y < 2816 && x >= 3328 && x < 3840 && aux > 0.48) return 4;
  return 0;
}

let FLOATS = new Float32Array(16);

function sheetFrame(S, P, B, FL) {
  const { F, I } = S,
    vs = new Set();
  for (const t of P.tris) for (let k = 0; k < 3; k++) vs.add(I[t * 3 + k]);
  const V = [...vs].map((v) => [F[v * GW], F[v * GW + 1], F[v * GW + 2], F[v * GW + 4], F[v * GW + 5]]);
  const rec = new Array(16).fill(0),
    idx = FL.length;
  if (B) {
    let A = V.map((v) => Math.atan2(v[2] - B.c[2], v[0] - B.c[0])).sort((a, b) => a - b),
      gap = A[0] + 2 * Math.PI - A[A.length - 1],
      a0 = A[0];
    for (let i = 1; i < A.length; i++)
      if (A[i] - A[i - 1] > gap) {
        gap = A[i] - A[i - 1];
        a0 = A[i];
      }
    const r = V.reduce((s, v) => s + Math.hypot(v[0] - B.c[0], v[2] - B.c[2]), 0) / V.length,
      span = 2 * Math.PI - gap;
    rec[7] = P.size[1];
    rec[9] = B.c[0];
    rec[10] = P.lo[1];
    rec[11] = B.c[2];
    rec[12] = 1;
    rec[13] = r;
    rec[14] = a0;
    rec[15] = Math.max(span, 0.05);
    FL.push(...rec);
    return { idx, full: span > 5.6 };
  }
  const du = P.uv[2] - P.uv[0],
    dv = P.uv[3] - P.uv[1];
  let n = V.length,
    ms = 0,
    mt = 0;
  const mp = [0, 0, 0];
  for (const v of V) {
    v[3] = (v[3] - P.uv[0]) / du;
    v[4] = (P.uv[3] - v[4]) / dv;
    ms += v[3] / n;
    mt += v[4] / n;
    for (let k = 0; k < 3; k++) mp[k] += v[k] / n;
  }
  let ss = 0,
    st = 0,
    tt = 0;
  const sp = [0, 0, 0],
    tp = [0, 0, 0];
  for (const v of V) {
    const a = v[3] - ms,
      b = v[4] - mt;
    ss += a * a;
    st += a * b;
    tt += b * b;
    for (let k = 0; k < 3; k++) {
      sp[k] += a * (v[k] - mp[k]);
      tp[k] += b * (v[k] - mp[k]);
    }
  }
  const det = ss * tt - st * st;
  if (Math.abs(det) < 1e-9) return null;
  const U = [0, 1, 2].map((k) => (sp[k] * tt - tp[k] * st) / det),
    W = [0, 1, 2].map((k) => (tp[k] * ss - sp[k] * st) / det);
  if (Math.hypot(...U) < 0.005 || Math.hypot(...W) < 0.005) return null;
  let N = nrm3(crs3(U, W));
  const n0 = S.nrm(I[P.tris[0] * 3]);
  if (dot3(N, n0) < 0) N = N.map((x) => -x);
  for (let k = 0; k < 3; k++) {
    rec[k] = mp[k] - U[k] * ms - W[k] * mt;
    rec[3 + k] = U[k];
    rec[6 + k] = W[k];
    rec[9 + k] = N[k];
  }
  FL.push(...rec);
  return { idx, full: false };
}

function select(S) {
  const FL = new Array(16).fill(0);
  const M = S.MAT,
    O = (S.opts && S.opts.goods) || {};
  const gain = O.gain ?? 1,
    dens = O.density ?? 1,
    budget = O.budget ?? 5e6;
  const fam = new Int8Array(256).fill(-1);
  const FAMS = [
    ['steel'],
    ['alu'],
    ['iron'],
    ['galv'],
    ['brass'],
    ['paint'],
    ['enamel'],
    ['ceramic'],
    ['glass'],
    ['plastic'],
    ['label'],
    ['food'],
    ['produce'],
    ['grain'],
    ['cloth', 'sack'],
    ['rope', 'rubber'],
  ];
  FAMS.forEach((L, i) => L.forEach((m) => (fam[M[m]] = i)));
  const all = S.tris(FAMS.flat());
  const beyond = [];
  if (O.beyond !== 0 && S.chunks) {
    const { F, I, U } = S,
      A = S.area;
    const BOX = [
      { lo: [-4.8, 1.5, -4.5], hi: [-4.1, 2.4, -3.6], m: [M.food, M.produce] },
      { lo: [-3.2, 1.5, -6.7], hi: [-1.2, 2.3, -5.6], m: [M.food, M.produce] },
    ];
    for (const c of S.chunks) {
      if (c.kind > 2 || c.kind === 1 || c.far || c.obj !== undefined) continue;
      const hit = BOX.filter((B) => ![0, 1, 2].some((a) => c.hi[a] < B.lo[a] || c.o[a] > B.hi[a]));
      if (!hit.length) continue;
      for (let t = c.i0 / 3, e = (c.i0 + c.ni) / 3; t < e; t++) {
        const v = I[t * 3] * GW,
          m = U[v + 6] >>> 24;
        if (m !== M.food && m !== M.produce) continue;
        if (S.taken[t]) continue;
        const x = F[v],
          y = F[v + 1],
          z = F[v + 2];
        if (x >= A.lo[0] && x <= A.hi[0] && y >= A.lo[1] && y <= A.hi[1] && z >= A.lo[2] && z <= A.hi[2]) continue;
        for (const B of hit)
          if (
            B.m.includes(m) &&
            x >= B.lo[0] &&
            x <= B.hi[0] &&
            y >= B.lo[1] &&
            y <= B.hi[1] &&
            z >= B.lo[2] &&
            z <= B.hi[2]
          ) {
            beyond.push(t);
            break;
          }
      }
    }
  }
  for (const t of beyond) all.push(t);
  const groupsIn = [[]];
  const extra = {};
  for (const t of all) {
    const m = S.U[S.I[t * 3] * GW + 6] >>> 24;
    if (m === M.sack || m === M.rubber) (extra[m] ||= []).push(t);
    else groupsIn[0].push(t);
  }
  let pieces = split(S, groupsIn[0], fam);
  for (const k in extra) pieces = pieces.concat(split(S, extra[k], fam));
  pieces.forEach((P) => measure(S, P));
  const VG = visGrid();
  const vis = (P) => {
    let best = 0;
    const nx = Math.min(6, Math.ceil(P.size[0] / 0.1)) || 1,
      ny = Math.min(6, Math.ceil(P.size[1] / 0.1)) || 1,
      nz = Math.min(6, Math.ceil(P.size[2] / 0.1)) || 1;
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= ny; j++)
        for (let k = 0; k <= nz; k++) {
          const x = Math.floor((P.lo[0] + (P.size[0] * i) / nx + 3.0) * 10),
            y = Math.floor((P.lo[1] + (P.size[1] * j) / ny + 0.1) * 10),
            z = Math.floor((P.lo[2] + (P.size[2] * k) / nz + 5.6) * 10);
          if (x < 0 || y < 0 || z < 0 || x >= 28 || y >= 26 || z >= 42) {
            best = Math.max(best, 14);
            continue;
          }
          const v = VG[(x * 26 + y) * 42 + z];
          if (v > best) best = v;
        }
    return best;
  };
  const merit = (P) => {
    let s = 0,
      px = 1e9;
    for (const V of VIEWS) {
      const d = sub3(P.c, V.e),
        z = dot3(d, V.d);
      if (z < 0.1) continue;
      const r = P.max * 0.5;
      if (Math.abs(dot3(d, V.r)) > z * V.k + r || Math.abs(dot3(d, V.u)) > z * V.k + r) continue;
      const mm = (2 * z * V.k) / 960;
      px = Math.min(px, mm);
      s += (V.w * Math.min(P.area, 1.5) * 0.35) / (mm * mm);
    }
    return [s, px];
  };
  const isMetal = (m) => m >= 1 && m <= 7;
  const keep = [];
  for (const P of pieces) {
    if (P.max < 0.012 || P.area < 4e-5) continue;
    const m = P.mat,
      soft = m === M.cloth || m === M.sack;
    if (P.sway > 0 && !(soft && P.sway <= 0.6 && O.sway !== 0)) continue;
    if (!P.loose && (isMetal(m) || m === M.rubber || m === M.plastic) && inBox(P.c, RANGE, 0.01)) continue;
    if (!P.loose && isMetal(m) && P.max < 0.08 && inBox(P.c, RANGE, 0.06)) continue;
    if (
      !P.loose &&
      isMetal(m) &&
      P.lo[1] < 0.1 &&
      P.hi[1] > 0.8 &&
      P.max > 0.7 &&
      inBox([P.c[0], 0.7, P.c[2]], RANGE, 0.02)
    )
      continue;
    if (!P.loose && (m === M.food || m === M.produce) && inBox(P.c, RANGE, 0.005)) continue;
    if (m === M.iron && P.hi[1] < 0.05) continue;
    if (P.c[1] > 2.25 || P.size[1] > 1.6) continue;
    const v = vis(P);
    const [s, px] = merit(P);
    P.vis = v;
    P.merit = s * (0.15 + v / 20);
    P.px = px;
    if (v === 0 && !O.all) continue;
    keep.push(P);
  }
  keep.forEach((P) => shape(S, P));
  const heatAt = (p) => {
    let h = 0;
    for (const b of BURNERS) {
      const d = Math.hypot(p[0] - b[0], (p[1] - b[1]) * 0.8, p[2] - b[2]);
      h = Math.max(h, clamp(1.25 - d / 0.75));
    }
    return h;
  };
  const bodies = [];
  const roundish = keep.filter(
    (P) =>
      P.round &&
      P.R > 0.012 &&
      (isMetal(P.mat) ||
        P.mat === M.ceramic ||
        P.mat === M.glass ||
        P.mat === M.plastic ||
        (P.mat === M.produce && Math.abs(P.aux - 0.76) < 0.005) ||
        (P.mat === M.food && P.aux > 0.99) ||
        (P.mat === M.grain && P.size[1] > 0.03)),
  );
  roundish.sort((a, b) => b.area - a.area);
  const famOf = (m) =>
    m === M.ceramic
      ? 1
      : m === M.glass || m === M.produce || m === M.food || m === M.grain
        ? 2
        : m === M.plastic
          ? 3
          : m === M.iron
            ? 4
            : 0;
  for (const P of roundish) {
    let host = null;
    for (const B of bodies) {
      const dc = Math.hypot(P.c[0] - B.c[0], P.c[2] - B.c[2]);
      if (dc > Math.max(0.006, B.R * 0.12) || P.R > B.R * 1.12) continue;
      if (P.lo[1] > B.hi + 0.004 || P.hi[1] < B.lo - 0.004) continue;
      const f = famOf(P.mat);
      if (f !== B.f) continue;
      if (f === 1 && P.size[1] > 0.012 && B.H > 0.012) continue;
      if (f === 0 && P.size[1] > 0.03 && B.H > 0.03 && P.R < B.R * 0.9) continue;
      if (f === 2 && P.mat === M.glass && B.glass && P.size[1] > 0.05 && B.H > 0.05 && P.lo[1] > B.hi - 0.01) continue;
      if (f === 3 && (P.size[1] > 0.05 || B.H > 0.08)) continue;
      host = B;
      break;
    }
    if (host) {
      host.parts.push(P);
      host.lo = Math.min(host.lo, P.lo[1]);
      host.hi = Math.max(host.hi, P.hi[1]);
      host.H = host.hi - host.lo;
      host.area += P.area;
      host.merit = Math.max(host.merit, P.merit);
      P.body = host;
    } else {
      const B = {
        c: P.c,
        R: P.R,
        lo: P.lo[1],
        hi: P.hi[1],
        H: P.size[1],
        f: famOf(P.mat),
        parts: [P],
        main: P,
        area: P.area,
        merit: P.merit,
        glass: P.mat === M.glass,
      };
      bodies.push(B);
      P.body = B;
    }
  }
  const out = [];
  const emit = (kind, P, g0, g1, o = {}) => {
    const d = P_[kind];
    const G = {
      name: KNAME[kind],
      tris: o.tris || P.tris,
      kind,
      edge: d[0],
      amp: o.amp || d[1],
      err: d[2],
      whole: true,
      cell: 0.15,
      g0,
      g1,
      smooth: d[3],
      fade: d[4],
      shadow: 1,
      bump: d[5],
      reach: 6,
      _merit: o.merit ?? P.merit,
      _area: o.area ?? P.area,
      _old: P.edge,
      _c: P.c,
      _max: o.max ?? P.max,
      _px: P.px,
    };
    Object.assign(G, o.set || {});
    out.push(G);
    return G;
  };
  const attach = (B, P) => {
    for (const t of P.tris) B.G.tris.push(t);
    B.G._area += P.area;
  };
  const bodyNear = (P, test) => {
    for (const B of bodies) if (test(B)) return B;
    return null;
  };
  for (const B of bodies) {
    const P = B.main,
      m = P.mat,
      tris = B.parts.length > 1 ? B.parts.flatMap((q) => q.tris) : P.tris;
    const seed = hash3(B.c),
      soot = Math.max(...B.parts.map((q) => q.m[2])),
      heat = Math.max(heatAt([B.c[0], B.lo, B.c[2]]), soot * 0.9);
    const g0 = [B.c[0], B.lo, B.c[2], B.R],
      o = { tris, area: B.area, merit: B.merit, max: Math.max(B.R * 2, B.H) };
    const D = B.R * 2,
      key = P.loose ? P.loose.key : '';
    const under =
      B.R < 0.06 && B.H < 0.05
        ? bodyNear(
            P,
            (Q) =>
              Q !== B &&
              Q.R >= B.R * 0.95 &&
              Math.hypot(Q.c[0] - B.c[0], Q.c[2] - B.c[2]) < 0.012 &&
              Math.abs(Q.hi - B.lo) < 0.02 &&
              (Q.f === 2 || Q.f === 3),
          )
        : null;
    if (
      (under || ((key === 'bottle' || key === 'jar' || key === 'shaker') && B.R < 0.05 && B.H < 0.05)) &&
      (B.f === 0 || B.f === 3)
    ) {
      B.kind = K.CAP;
      const [cr, cg, cb] = P.col,
        cork = m === M.plastic && B.R < 0.02 && cr > cg * 1.2 && cg > cb * 1.6 && cg > cr * 0.5;
      const style = cork ? 2 : B.f === 0 && (B.H > B.R * 1.0 || key === 'shaker') ? 3 : B.f === 0 ? 1 : 0;
      emit(K.CAP, P, g0, [B.H, seed, style, gain], o);
      continue;
    }
    if (B.f === 1) {
      const crock = B.H > D * 0.75;
      B.kind = crock ? K.CROCK : K.BOWL;
      B.g = [g0, [B.H, seed, 0, gain]];
      B.G = emit(B.kind, P, g0, B.g[1], o);
      B.G._stack = bodies.some(
        (Q) =>
          Q !== B &&
          Q.f === 1 &&
          Q.lo > B.lo + 0.003 &&
          Q.lo < B.hi &&
          Math.hypot(Q.c[0] - B.c[0], Q.c[2] - B.c[2]) < 0.03,
      );
      let below = 0;
      for (const Q of bodies)
        if (
          Q !== B &&
          Q.f === 1 &&
          B.lo > Q.lo + 0.003 &&
          B.lo < Q.hi &&
          Math.hypot(Q.c[0] - B.c[0], Q.c[2] - B.c[2]) < 0.03
        )
          below = Math.max(below, Q.hi);
      B.G._below = below;
      if (
        B.G._stack ||
        bodies.some(
          (Q) =>
            Q !== B &&
            Q.f === 1 &&
            B.lo > Q.lo + 0.003 &&
            B.lo < Q.hi &&
            Math.hypot(Q.c[0] - B.c[0], Q.c[2] - B.c[2]) < 0.03,
        )
      )
        B.g[1][2] = 2;
      continue;
    }
    if (B.f === 2) {
      if (m === M.grain && !B.parts.some((q) => q.mat === M.glass) && !key) {
        emit(K.GRAIN, P, g0, [B.H, seed, 0, gain], o);
        continue;
      }
      B.kind = K.GLASS;
      emit(K.GLASS, P, g0, [B.H, seed, B.H / D, gain], o);
      continue;
    }
    if (B.f === 3) {
      if (B.H > D * 1.3 && D < 0.14) {
        B.kind = K.BOTTLE;
        B.g = [g0, [B.H, seed, 0, gain]];
        B.G = emit(K.BOTTLE, P, g0, B.g[1], o);
      } else if (D < 0.1 && B.H < 0.05) {
        B.kind = K.CAP;
        emit(K.CAP, P, g0, [B.H, seed, 0, gain], o);
      } else emit(K.CRATE, P, g0, [B.H, seed, 1, gain], o);
      continue;
    }
    if (B.f === 4) {
      emit(K.IRON, P, g0, [B.H, seed, heat, gain], o);
      continue;
    }
    if (D < 0.04 && B.H > 0.25) {
      emit(K.FRAME, P, [0, 1, 0, B.lo], [B.H, seed, heat, gain], {
        ...o,
        set: B.H > 0.6 ? { whole: false, cell: 0.25 } : {},
      });
      continue;
    }
    if (D < 0.04) {
      emit(K.TOOL, P, [P.c[0], P.c[1], P.c[2], P.max], [seed, heat, 0, gain], o);
      continue;
    }
    const shiny = m === M.steel ? 1 - clamp(P.auxm) * 0.7 : m === M.alu ? 0.55 : 0.4;
    if (B.H < 0.025 && D > 0.08 && B.parts.every((q) => q.up < 0.6)) {
      emit(K.RIM, P, g0, [B.H, seed, heat, gain], o);
      continue;
    }
    if (B.H < 0.008 && B.lo < 0.6) continue;
    if (B.H < D * 0.3) {
      B.kind = K.LID;
      B.g = [g0, [B.H, seed, m === M.paint || m === M.enamel ? 1 : 0, gain]];
      B.G = emit(K.LID, P, g0, B.g[1], o);
      continue;
    }
    if (m === M.enamel) {
      B.kind = K.ENAMEL;
      B.g = [g0, [B.H, seed, heat, gain]];
      B.G = emit(K.ENAMEL, P, g0, B.g[1], o);
      continue;
    }
    if (m === M.paint || m === M.brass || (m === M.steel && D < 0.16 && B.H > D * 0.7)) {
      B.kind = K.TIN;
      B.g = [g0, [B.H, seed, m === M.paint ? 1 : 0, gain * (B.H > 0.4 ? 0.3 : 1)]];
      B.G = emit(K.TIN, P, g0, B.g[1], o);
      continue;
    }
    B.kind = K.POT;
    B.g = [g0, [B.H, seed, heat, gain * (1.15 - 0.4 * shiny)]];
    B.G = emit(K.POT, P, g0, B.g[1], o);
  }
  const hostOf = (P) => {
    let best = null;
    for (const B of bodies) {
      if (!B.kind) continue;
      if (P.c[1] < B.lo - 0.01 || P.c[1] > B.hi + 0.01) continue;
      const d = Math.hypot(P.c[0] - B.c[0], P.c[2] - B.c[2]);
      if (d > B.R * 1.15) continue;
      if (Math.max(P.size[0], P.size[2]) > B.R * 2.3) continue;
      if (!best || B.area > best.area) best = B;
    }
    return best;
  };
  const hosts = bodies.filter((B) => B.g && B.G && B.kind !== K.LID);
  const ride = (B, P) => {
    (B.riders ||= []).push(...P.tris);
    P.done = true;
  };
  const wraps = new Map();
  const TAU = 2 * Math.PI,
    wrapA = (a) => a - TAU * Math.floor(a / TAU);
  const arcOf = (P, B) => {
    const { F, I } = S,
      A = [];
    for (const t of P.tris)
      for (let k = 0; k < 3; k += P.tris.length > 60 ? 2 : 1) {
        const o = I[t * 3 + k] * GW;
        A.push(Math.atan2(F[o + 2] - B.c[2], F[o] - B.c[0]));
      }
    A.sort((a, b) => a - b);
    let gap = A[0] + TAU - A[A.length - 1],
      a0 = A[0];
    for (let i = 1; i < A.length; i++)
      if (A[i] - A[i - 1] > gap) {
        gap = A[i] - A[i - 1];
        a0 = A[i];
      }
    return [a0, TAU - gap];
  };
  const touch = (a, b) => wrapA(b[0] - a[0] + 0.06) < a[1] + 0.12 || wrapA(a[0] - b[0] + 0.06) < b[1] + 0.12;
  for (const P of keep) {
    if (P.mat !== M.label || P.body) continue;
    const sb = substrate((P.uv[0] + P.uv[2]) / 2, (P.uv[1] + P.uv[3]) / 2, P.aux);
    if (sb !== 0 && sb !== 5 && sb !== 6) continue;
    if (P.up >= 0.5 || (P.loose && P.loose.key === 'packet')) continue;
    const B = hostOf(P);
    if (!B || B.kind === K.CAP) continue;
    if (B.g && B.kind !== K.BOWL && B.kind !== K.CROCK && sb !== 0) continue;
    let L = wraps.get(B);
    if (!L) wraps.set(B, (L = []));
    const arc = arcOf(P, B);
    P.arc = arc;
    const Q = L.find(
      (w) => P.lo[1] < w.hi[1] - 0.005 && P.hi[1] > w.lo[1] + 0.005 && w.arcs.some((a) => touch(a, arc)),
    );
    if (Q) {
      Q.arcs.push(arc);
      Q.tris = Q.tris.concat(P.tris);
      Q.lo = Q.lo.map((v, a) => Math.min(v, P.lo[a]));
      Q.hi = Q.hi.map((v, a) => Math.max(v, P.hi[a]));
      Q.area += P.area;
      Q.merit += P.merit;
      Q.parts++;
    } else
      L.push({
        arcs: [arc],
        tris: P.tris.slice(),
        lo: P.lo.slice(),
        hi: P.hi.slice(),
        area: P.area,
        merit: P.merit,
        P,
        sb,
        parts: 1,
      });
    P.done = true;
  }
  for (const [B, L] of wraps)
    for (const w of L) {
      w.size = w.hi.map((v, a) => v - w.lo[a]);
      w.max = Math.max(...w.size);
      w.fr = sheetFrame(S, w, B, FL);
      w.extra = [];
    }
  const hostFor = (P, reach) => {
    let best = null,
      bd = 1e9;
    for (const B of grid.get(gk(P.c[0], P.c[2])) || []) {
      if (!B.g || !B.G || B.kind === K.LID) continue;
      if (P.c[1] < B.lo - 0.01 || P.c[1] > B.hi + 0.012 || P.max > Math.max(B.R * 2.4, B.H * 1.2)) continue;
      const d = Math.hypot(P.c[0] - B.c[0], P.c[2] - B.c[2]);
      if (d > B.R + reach) continue;
      const e = Math.abs(d - B.R);
      if (e < bd) {
        bd = e;
        best = B;
      }
    }
    return best;
  };
  const onWall = (B, P) => {
    const { F, I } = S;
    let n = 0,
      hit = 0;
    const st = Math.max(1, Math.floor(P.tris.length / 12));
    for (let i = 0; i < P.tris.length; i += st) {
      const o = I[P.tris[i] * 3] * GW,
        r = Math.hypot(F[o] - B.c[0], F[o + 2] - B.c[2]);
      n++;
      if (r > B.R * (B.f === 1 || B.f === 3 ? 0.45 : 0.75) && r < B.R + 0.012) hit++;
    }
    return hit > n * 0.6;
  };
  const grid = new Map(),
    gk = (x, z) => Math.floor(x * 5) * 1000 + Math.floor(z * 5);
  const mark = (B, pad) => {
    for (let x = Math.floor((B.c[0] - B.R - pad) * 5); x <= Math.floor((B.c[0] + B.R + pad) * 5); x++)
      for (let z = Math.floor((B.c[2] - B.R - pad) * 5); z <= Math.floor((B.c[2] + B.R + pad) * 5); z++) {
        const k = x * 1000 + z;
        let l = grid.get(k);
        if (!l) grid.set(k, (l = []));
        if (!l.includes(B)) l.push(B);
      }
  };
  for (const B of hosts) mark(B, 0.08);
  for (const B of wraps.keys()) mark(B, 0.02);
  const extraP = [];
  for (const nm of ['liquid', 'paper', 'tape', 'plain']) {
    const L = S.tris([nm], (t) => {
      const o = S.I[t * 3] * GW;
      return grid.has(gk(S.F[o], S.F[o + 2]));
    });
    if (L.length)
      for (const P of split(S, L, fam)) {
        measure(S, P);
        if (P.sway === 0) extraP.push(P);
      }
  }
  for (const P of pieces.concat(extraP)) {
    if (P.body || P.done || P.sway > 0) continue;
    const near = grid.get(gk(P.c[0], P.c[2]));
    if (!near) continue;
    const m = P.mat,
      key = P.loose ? P.loose.key : '';
    if (m === M.food || m === M.liquid || m === M.produce || m === M.paper || m === M.tape || m === M.plain) {
      if (key === 'bowl') continue;
      if ((m === M.paper || m === M.tape || (m === M.food && P.size[1] > 0.015)) && P.max < 0.3) {
        let done = false;
        for (const B of near) {
          const L = wraps.get(B);
          if (!L) continue;
          if (Math.abs(P.c[0] - B.c[0]) > B.R + 0.01 || Math.abs(P.c[2] - B.c[2]) > B.R + 0.01) continue;
          const d = Math.hypot(P.c[0] - B.c[0], P.c[2] - B.c[2]);
          if (d < B.R * 0.85 || d > B.R + 0.008) continue;
          const pa = Math.atan2(P.c[2] - B.c[2], P.c[0] - B.c[0]);
          for (const w of L)
            if (
              P.hi[1] > w.lo[1] &&
              P.lo[1] < w.hi[1] &&
              wrapA(pa - FL[w.fr.idx + 14] + 0.05) < FL[w.fr.idx + 15] + 0.1
            ) {
              for (const t of P.tris) w.extra.push(t);
              P.done = done = true;
              break;
            }
          if (done) break;
        }
        if (done) continue;
      }
      const B = hostFor(P, 0.012);
      if (!B) continue;
      if (B.f === 1 && m !== M.liquid && m !== M.food) continue;
      if (onWall(B, P)) {
        if (B.f === 1 && P.max > 0.06) continue;
        ride(B, P);
        continue;
      }
      if (
        B.f === 0 &&
        (m === M.food || m === M.liquid) &&
        Math.hypot(P.c[0] - B.c[0], P.c[2] - B.c[2]) < B.R &&
        P.lo[1] > B.lo - 0.005 &&
        P.max > B.R * 1.2
      )
        ride(B, P);
      continue;
    }
    if ((isMetal(m) && !P.loose) || (isMetal(m) && P.max < 0.05)) {
      if (m === M.iron) continue;
      const B = hostFor(P, 0.07);
      if (!B || B.f !== 0) continue;
      const d = Math.hypot(P.c[0] - B.c[0], P.c[2] - B.c[2]);
      if (P.max < 0.05 && onWall(B, P)) {
        ride(B, P);
        continue;
      }
      if (
        B.kind === K.POT &&
        d > B.R * 0.85 &&
        P.max < B.R * 1.6 &&
        P.lo[1] > B.lo &&
        P.hi[1] < B.hi + 0.01 &&
        P.size[1] < B.H * 0.7
      )
        ride(B, P);
    }
  }
  for (const [B, L] of wraps)
    for (const w of L) {
      const fr = w.fr,
        i = fr.idx,
        seed = hash3(w.P.c);
      const a0 = FL[i + 14],
        span = FL[i + 15],
        face = Math.atan2(-2.71 - B.c[2], 0.68 - B.c[0]);
      let rel = (face - a0) / (2 * Math.PI);
      rel = (rel - Math.floor(rel)) * 2 * Math.PI;
      if (fr.full) {
        const u = rel / span + (seed > 0.5 ? 0.1 : -0.1);
        FL[i] = u - Math.floor(u);
      } else {
        const mid = rel > span ? (rel - span < 2 * Math.PI - rel ? 1 : 0) : rel / span;
        FL[i] = mid > 0.5 ? 1 : 0;
        if (Math.abs(mid - 0.5) < 0.1) FL[i] = seed > 0.5 ? 1 : 0;
      }
      FL[i + 1] = (seed * 7.3) % 1 > 0.45 ? 1 : 0;
      let g1 = [0, 0, 0, 0];
      if (B.g && B.G && B.kind !== K.LID) {
        if (B.fi === undefined) {
          B.fi = FL.length;
          FL.push(...B.g[0], ...B.g[1]);
        }
        g1 = [B.fi, B.kind, 0, 1];
      }
      const G = emit(K.LABEL, w.P, [i, seed, gain * (w.sb === 5 ? 0.5 : 1), fr.full ? 1 : 0], g1, {
        tris: w.tris.concat(w.extra),
        area: w.area,
        merit: w.merit,
        max: w.max,
      });
      if (g1[3]) G._host = B.G;
      G._capK = Math.min(1.8, w.parts);
    }
  const buckets = new Map();
  const bucket = (kind, P, variant = 0) => {
    const k = kind + ':' + variant + ':' + P.c.map((x) => Math.floor(x / 0.3)).join(',');
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = { kind, variant, tris: [], area: 0, merit: 0, P, n: 0, max: 0 }));
    for (const t of P.tris) b.tris.push(t);
    b.area += P.area;
    b.merit += P.merit;
    b.n++;
    b.max = Math.max(b.max, P.max);
  };
  const tube = (P) => {
    const du = P.uv[2] - P.uv[0],
      dv = P.uv[3] - P.uv[1];
    const sw = dv * P.sv > du * P.su;
    return sw
      ? { g0: [P.uv[1], P.uv[0], dv, du], sw: 1, L: dv * P.sv, C: du * P.su }
      : { g0: [P.uv[0], P.uv[1], du, dv], sw: 0, L: du * P.su, C: dv * P.sv };
  };
  const topFirst = (P, t) => {
    const { F, I } = S;
    let a = 0,
      na = 0,
      b = 0,
      nb = 0;
    const ax = 4 + t.sw;
    for (let i = 0; i < P.tris.length; i += 2) {
      const o = I[P.tris[i] * 3] * GW,
        u = (F[o + ax] - t.g0[0]) / t.g0[2];
      if (u < 0.3) {
        a += F[o + 1];
        na++;
      } else if (u > 0.7) {
        b += F[o + 1];
        nb++;
      }
    }
    if (na && nb && b / nb > a / na) {
      t.g0[0] += t.g0[2];
      t.g0[2] = -t.g0[2];
    }
  };
  const tubeOK = (P, t) =>
    t.C > 0.004 && t.L > t.C * 0.6 && t.L < 6 && P.su > 0.3 && P.su < 3 && P.sv > 0.3 && P.sv < 3;
  const cloths = keep.filter((P) => P.mat === M.cloth).sort((a, b) => b.area - a.area);
  for (const P of cloths) {
    if (P.done) continue;
    P.shell = [P];
    for (const Q of cloths)
      if (
        Q !== P &&
        !Q.done &&
        !Q.shell &&
        [0, 1, 2].every((a) => Q.lo[a] > P.lo[a] - 0.015 && Q.hi[a] < P.hi[a] + 0.015)
      ) {
        Q.done = true;
        P.shell.push(Q);
      }
  }
  const boxes = keep.filter(
    (P) =>
      !P.body && (P.mat === M.paint || P.mat === M.steel || P.mat === M.plastic) && P.max > 0.15 && P.ext[2] > 0.08,
  );
  for (const P of keep) {
    if (P.body || P.done) continue;
    const m = P.mat,
      seed = hash3(P.c),
      [L, W, Th] = P.ext,
      key = P.loose ? P.loose.key : '';
    const [r, g, b] = P.col,
      mx = Math.max(r, g, b),
      mn = Math.min(r, g, b),
      sat = mx > 0 ? (mx - mn) / mx : 0;
    if (isMetal(m)) {
      const heat = Math.max(heatAt(P.c), P.m[2] * 0.9);
      if (m === M.paint && P.max < 0.035) continue;
      if (m === M.iron) {
        if (P.max < 0.03) continue;
        emit(K.IRON, P, [P.c[0], P.lo[1], P.c[2], 0], [P.size[1], seed, heat, gain], {
          set: P.max > 0.5 ? { whole: false, cell: 0.2 } : {},
        });
        continue;
      }
      if (m === M.paint && P.max > 0.1 && P.max < 0.45 && Th > 0.08) {
        emit(K.TIN, P, [P.c[0], P.lo[1], P.c[2], -P.R], [P.size[1], seed, 1, gain]);
        continue;
      }
      if (Th < 0.06 && W > 0.12 && Math.abs(P.ax[2][1]) > 0.85) {
        if (P.ny < -0.5 || P.c[1] < 0.3) continue;
        emit(K.TOP, P, [P.hi[1], P.ax[0][0], P.ax[0][2], seed], [P.c[0], P.c[2], heat, gain], {
          set: { whole: false, cell: 0.2, edge: 0.003 },
        });
        continue;
      }
      if (W > 0.12 && (Th < 0.08 || (P.area < 2.2 * L * W * 1.3 && P.size[1] > 0.15 && P.up < 0.3 && P.max > 0.25))) {
        emit(
          K.SHEET,
          P,
          [P.lo[1], P.hi[1], seed, m === M.enamel ? 2 : m === M.paint ? 1 : 0],
          [P.c[0], P.c[2], heat, gain],
          { set: P.max > 0.4 ? { whole: false, cell: 0.2 } : {} },
        );
        continue;
      }
      if (L > 0.25 && W < 0.12) {
        emit(K.FRAME, P, [P.ax[0][0], P.ax[0][1], P.ax[0][2], dot3(P.ax[0], P.g) - L / 2], [L, seed, heat, gain], {
          set: L > 0.6 ? { whole: false, cell: 0.25 } : {},
        });
        continue;
      }
      if (P.max < 0.05) continue;
      if (m === M.paint && P.max > 0.1 && Th > 0.05) {
        emit(K.TIN, P, [P.c[0], P.lo[1], P.c[2], -P.R], [P.size[1], seed, 1, gain]);
        continue;
      }
      if (m === M.enamel && P.max > 0.07) {
        emit(K.ENAMEL, P, [P.c[0], P.lo[1], P.c[2], -P.R], [P.size[1], seed, heat, gain]);
        continue;
      }
      bucket(K.TOOL, P, heat > 0.4 ? 1 : 0);
      continue;
    }
    if (m === M.ceramic) {
      const B = hostOf(P);
      if (B && B.g && B.f === 1) {
        attach(B, P);
      } else if (P.max > 0.05) emit(K.BOWL, P, [P.c[0], P.lo[1], P.c[2], P.R], [P.size[1], seed, 1, gain]);
      continue;
    }
    if (m === M.glass) {
      if (P.max > 0.1) emit(K.CRATE, P, [P.c[0], P.lo[1], P.c[2], P.R], [P.size[1], seed, 2, gain]);
      continue;
    }
    if (m === M.plastic) {
      if (P.max < 0.05) continue;
      if (P.max > 0.12)
        emit(K.CRATE, P, [P.c[0], P.lo[1], P.c[2], P.R], [P.size[1], seed, 0, gain], {
          set: P.max > 0.5 ? { whole: false, cell: 0.2 } : {},
        });
      else bucket(K.CRATE, P, 3);
      continue;
    }
    if (m === M.label) {
      const cu = (P.uv[0] + P.uv[2]) / 2,
        cv = (P.uv[1] + P.uv[3]) / 2,
        sb = substrate(cu, cv, P.aux);
      const w = (P.uv[2] - P.uv[0]) * P.su,
        h = (P.uv[3] - P.uv[1]) * P.sv;
      if (!(w > 0.01 && h > 0.008 && w < 3 && h < 3)) continue;
      const B = hostOf(P);
      if (sb === 1) {
        if (B && B.g) attach(B, P);
        continue;
      }
      if (sb === 7) continue;
      if (sb === 4 && B && B.g) {
        attach(B, P);
        continue;
      }
      if (sb === 2) {
        emit(K.SACK, P, [P.c[0], P.lo[1], P.c[2], P.size[1]], [seed, 0, 0, gain * 0.5]);
        continue;
      }
      const wrapped = P.flatN < 0.93 && P.up < 0.5;
      if (key === 'packet' || (sb === 5 && !wrapped && !B) || (wrapped && !B)) {
        emit(K.PACK, P, [0, seed, gain, 0], [0, 0, 0, 0]);
        continue;
      }
      if (B && sb !== 3 && P.up < 0.5) {
        if (B.kind === K.CAP) continue;
        if (B.g && B.kind !== K.BOWL && B.kind !== K.CROCK && sb !== 0) {
          attach(B, P);
          continue;
        }
        continue;
      }
      const fr = sheetFrame(S, P, null, FL);
      if (!fr) continue;
      const stuck = inBox(P.c, RANGE, 0.05) || boxes.some((Q) => inBox(P.c, Q, 0.02));
      emit(K.CARD, P, [fr.idx, seed, gain * (stuck ? 0.3 : sb === 3 ? 0.6 : P.up > 0.7 ? 0.5 : 1), 0], [0, 0, 0, 0]);
      continue;
    }
    if (m === M.food) {
      const t = tube(P),
        hang = P.c[1] > 1.2 && !P.loose;
      if (hang && Math.abs(P.aux - 0.55) < 0.005 && L > 0.1) {
        emit(K.CURED, P, [P.c[0], P.lo[1], P.c[2], P.size[1]], [seed, W, 0, gain]);
        continue;
      }
      if (hang && L > 0.08 && W < 0.05 && tubeOK(P, t) && t.C > 0.045 && t.C < 0.2 && r > g * 1.5) {
        emit(K.SAUSAGE, P, t.g0, [t.sw, seed, t.C / 6.283, gain]);
        continue;
      }
      if (hang && P.c[1] > 1.4 && L > 0.12 && W >= 0.05) {
        emit(K.CURED, P, [P.c[0], P.lo[1], P.c[2], P.size[1]], [seed, W, 0, gain]);
        continue;
      }
      if (P.max < 0.02 || P.c[1] < 0.1) continue;
      if (
        P.up > 0.6 &&
        W > 0.05 &&
        Th < 0.03 &&
        (P.m[3] > 0.3 || P.aux > 0.6 || (P.round && P.cover > 0.9 && P.tris.length > 100 && Th < 0.015 && P.m[1] > 0.3))
      ) {
        emit(K.SAUCE, P, [P.c[0], P.c[1], P.c[2], P.R], [seed, 0, 0, gain]);
        continue;
      }
      if (Th < 0.004 || W < 0.018) continue;
      if (P.m[2] > 0.2) continue;
      if (key === 'bottle' || key === 'jar') continue;
      if (r > g * 1.3 && P.aux < 0.7 && P.max < 0.08 && key === 'bowl') {
        bucket(K.MEAT, P);
        continue;
      }
      if (P.up > 0.6 && W > 0.05) {
        emit(K.SAUCE, P, [P.c[0], P.c[1], P.c[2], P.R], [seed, 1, 0, gain]);
        continue;
      }
      continue;
    }
    if (m === M.produce) {
      if (P.max < 0.016 || key === 'bottle' || key === 'jar' || key === 'eggTray' || Math.abs(P.aux - 0.76) < 0.005)
        continue;
      if (Math.abs(P.aux - 0.08) < 0.004 && P.max > 0.05) continue;
      if (Math.abs(P.aux - 0.12) < 0.004 || Math.abs(P.aux - 0.25) < 0.004) continue;
      const t = tube(P);
      const red = r > g * 2.5 && sat > 0.6;
      if (red && L > 0.04 && L > W * 1.8 && tubeOK(P, t) && t.C < 0.16) {
        topFirst(P, t);
        emit(K.CHILLI, P, t.g0, [t.sw, seed, t.C / 6.283, gain * (P.c[1] > 1.2 || P.aux > 0.35 ? 1 : 0.5)]);
        continue;
      }
      if (red && P.c[1] > 1.5 && P.size[1] > 0.06) {
        emit(K.CURED, P, [P.c[0], P.lo[1], P.c[2], P.size[1]], [seed, W, 1, gain]);
        continue;
      }
      if (P.max > 0.16) continue;
      const onion = Math.abs(P.aux - 0.18) < 0.005 || Math.abs(P.aux - 0.45) < 0.005;
      const garlic =
        mx > 0.3 &&
        sat < 0.55 &&
        g <= r * 1.02 &&
        (Math.abs(P.aux - 0.15) < 0.005 ||
          Math.abs(P.aux - 0.1) < 0.005 ||
          Math.abs(P.aux - 0.3) < 0.005 ||
          P.c[1] > 1.2);
      if ((onion || garlic) && P.max > 0.03 && Th > W * 0.5) {
        emit(K.BULB, P, [P.c[0], P.c[1], P.c[2], P.max / 2], [seed, garlic ? 1 : 0, 0, gain]);
        continue;
      }
      if (P.max < 0.035) {
        if (key === 'bowl' && P.vis > 12) bucket(K.ROOT, P, 1);
        continue;
      }
      emit(K.ROOT, P, [P.c[0], P.c[1], P.c[2], P.max / 2], [seed, 0, 0, gain]);
      continue;
    }
    if (m === M.grain) {
      if (P.max > 0.03 && !key) emit(K.GRAIN, P, [P.c[0], P.lo[1], P.c[2], P.R], [P.size[1], seed, 0, gain]);
      continue;
    }
    if (m === M.cloth) {
      if (P.max < 0.08) continue;
      if (P.area < 0.01) continue;
      const terry = Math.round(P.aux) === 3,
        dbl = P.shell.length > 1 || P.area > 1.5 * L * W;
      let nd = P.ax[2];
      const lying = Math.abs(nd[1]) > 0.4;
      if (lying) {
        if (nd[1] < 0) nd = nd.map((x) => -x);
      } else if (dot3(nd, [-1.3 - P.c[0], 1.2 - P.c[1], -3.6 - P.c[2]]) < 0) nd = nd.map((x) => -x);
      const against = !lying && P.c[0] > -1.5 && P.c[0] < -0.6 && P.c[1] < 0.95 && P.c[2] > -4.8 && P.c[2] < -1.8;
      if (against && dot3(nd, [P.c[0] + 1.05, 0, P.c[2] + 3.94]) < 0) nd = nd.map((x) => -x);
      const tris = P.tris.slice(),
        rim = [];
      let area = P.area;
      for (const Q of P.shell.slice(1)) {
        if (Math.abs(Q.uv[0] - P.uv[0]) < 0.01 && Math.abs(Q.uv[3] - P.uv[3]) < 0.01) {
          for (const t of Q.tris) tris.push(t);
          area += Q.area;
        } else for (const t of Q.tris) rim.push(t);
      }
      const cover =
        !terry &&
        Math.abs(nd[1]) > 0.8 &&
        hosts.some((B) => Math.hypot(B.c[0] - P.c[0], B.c[2] - P.c[2]) < B.R && Math.abs(B.hi - P.c[1]) < 0.08);
      const idx = FL.length,
        wid = lying ? Math.min(P.size[0], P.size[2]) : Math.hypot(P.size[0], P.size[2]);
      FL.push(
        P.uv[0],
        P.uv[1],
        P.uv[2] - P.uv[0],
        P.uv[3] - P.uv[1],
        nd[0],
        nd[1],
        nd[2],
        (dbl ? 1 : 0) + (Math.round(P.aux) === 2 ? 2 : 0) + (lying ? 4 : 0) + (against ? 8 : 0),
        P.c[0],
        P.c[1],
        P.c[2],
        P.hi[1],
        P.size[1],
        seed,
        gain * (cover ? 0.3 : 1),
        wid,
      );
      const G = emit(terry ? K.TERRY : K.CLOTH, P, [0, 0, 0, 0], [idx, 0, 0, 0], { tris, area });
      G._rim = rim;
      continue;
    }
    if (m === M.sack) {
      if (P.max > 0.2) emit(K.SACK, P, [P.c[0], P.lo[1], P.c[2], P.size[1]], [seed, 0, 0, gain * 0.6]);
      continue;
    }
    if (m === M.rope || m === M.rubber) {
      const t = tube(P);
      if (P.max < 0.025 || (m === M.rubber && P.c[1] < 0.1)) continue;
      if (tubeOK(P, t) && t.C < 0.12) {
        emit(m === M.rope ? K.ROPE : K.HOSE, P, t.g0, [t.sw, seed, t.C / 6.283, gain], {
          set: L > 0.6 ? { whole: false, cell: 0.25 } : {},
        });
        continue;
      }
      if (m === M.rope) bucket(K.ROPE, P, 1);
      else if (P.max > 0.04 && P.c[1] > 0.1) bucket(K.HOSE, P, 1);
      continue;
    }
  }
  for (const b of buckets.values()) {
    const P = b.P,
      seed = hash3(P.c),
      o = { tris: b.tris, area: b.area, merit: b.merit, max: b.max };
    if (b.kind === K.TOOL) emit(K.TOOL, P, [P.c[0], P.c[1], P.c[2], b.max], [seed, b.variant ? 0.7 : 0.1, 0, gain], o);
    else if (b.kind === K.CRATE) emit(K.CRATE, P, [P.c[0], P.lo[1], P.c[2], 0.03], [0.05, seed, 3, gain], o);
    else if (b.kind === K.MEAT) emit(K.MEAT, P, [P.c[0], P.c[1], P.c[2], b.max / 2], [seed, 0, 0, gain], o);
    else if (b.kind === K.ROOT) emit(K.ROOT, P, [P.c[0], P.c[1], P.c[2], 0.012], [seed, 1, 0, gain], o);
    else emit(b.kind, P, [0, 0, 0, 0], [2, seed, 0.004, gain], o);
  }
  const isBeyond = (G) => G._c[0] < S.area.lo[0] || G._c[2] < S.area.lo[2];
  const dens2 = (G) =>
    (G._merit / Math.sqrt(Math.max(G._area, 0.002))) *
    (BOOST[G.kind] || 1) *
    (G._c[1] < 0.6 && G.kind !== K.TERRY && G.kind !== K.CLOTH && G.kind !== K.SACK ? 0.5 : 1);
  const sorted = out
      .filter((G) => !isBeyond(G))
      .map(dens2)
      .sort((a, b) => b - a),
    ref = sorted[Math.floor(sorted.length * 0.15)] || 1;
  const { F, I } = S;
  const densityOf = (G) => {
    const k = G.kind;
    if (
      !(
        k === K.POT ||
        k === K.TIN ||
        k === K.BOWL ||
        k === K.CROCK ||
        k === K.CAP ||
        k === K.GLASS ||
        k === K.BOTTLE ||
        k === K.ENAMEL
      ) ||
      G.g0[3] <= 0
    )
      return null;
    const [cx, y0, cz, R] = G.g0,
      H = Math.max(G.g1[0], 0.01),
      fl = Math.hypot(0.68 - cx, -2.71 - cz),
      fx = (0.68 - cx) / fl,
      fz = (-2.71 - cz) / fl;
    const below = G._below || -1,
      stack = G._stack,
      cer = k === K.BOWL || k === K.CROCK;
    return (x, y, z, t) => {
      const dx = x - cx,
        dz = z - cz,
        r = Math.hypot(dx, dz) || 1e-6,
        h = (y - y0) / H;
      const n = S.nrm(I[t * 3]);
      if (k === K.CAP) return r < R * 0.8 && Math.abs(n[1]) > 0.7 ? 2.5 : 1;
      if (n[1] < -0.8 && h < 0.15) return 4;
      let d = 1;
      if (cer) {
        if (y < below - 0.012) return 3.5;
        if (stack && (n[0] * dx + n[2] * dz) / r < 0.1 && h < 0.8) return 3;
        if (r < R * 0.55 && h < 0.4) d = 2;
      } else {
        if (r < R * 0.7 && Math.abs(n[1]) > 0.6) d = 3;
        else if ((n[0] * dx + n[2] * dz) / r < -0.3 && h < 0.7) d = 2.5;
      }
      const f = (dx * fx + dz * fz) / r;
      if (f < -0.45) d *= 1.8;
      if (h > 0.85 && d === 1) d = 0.85;
      return d;
    };
  };
  const cost = (G, e, lv = 0) => {
    let c = 0;
    const L = G._len,
      lim = e * G.nmax * 0.95,
      mul = 2 ** lv;
    for (let i = 0; i < L.length; i += 3) {
      let l = L[i],
        m = L[i + 1],
        k = 1;
      for (let j = 0; j < 8 && l > lim; j++) {
        if (m > lim) {
          m *= 0.5;
          k *= 4;
        } else k *= 2;
        l = Math.max(l * 0.5, m);
      }
      const x = l / (e * L[i + 2] * mul);
      c += k * (x <= 1.11 ? 1 : 4 ** Math.min(4, Math.ceil(Math.log2(x) - 0.15)));
    }
    return c * G._w;
  };
  const d2 = (a, b) => (F[a] - F[b]) ** 2 + (F[a + 1] - F[b + 1]) ** 2 + (F[a + 2] - F[b + 2]) ** 2;
  const kept = [];
  for (const G of out) {
    let imp = clamp(dens2(G) / ref, 0, 1.5);
    if (isBeyond(G)) {
      if (!(G.kind === K.CURED || (G.kind === K.BULB && G.g1[1] > 0.5))) continue;
      imp = 0.6;
    }
    G._imp = imp;
    G._raw = dens2(G) / ref;
    if (imp < (O.cut ?? 0.4)) continue;
    const kk = G.kind,
      nt = G.tris.length;
    if (kk === K.GLASS && (nt > 1200 || imp < 0.8)) continue;
    if (kk === K.ROOT || kk === K.HOSE || (kk === K.GRAIN && imp < 0.8)) continue;
    if ((kk === K.TOOL || kk === K.IRON || kk === K.CRATE || kk === K.FRAME || kk === K.TOP) && imp < 0.9) continue;
    if (kk === K.TOOL && G._max < 0.1) continue;
    if (kk === K.TIN && G.g1[0] > 0.4) continue;
    if (kk === K.SHEET && G.g0[3] === 1 && G.g1[2] > 0.5) continue;
    if (G._c[1] < 0.6 && kk !== K.TERRY && kk !== K.CLOTH && kk !== K.SACK && imp < 1.2) continue;
    if (kk === K.TOP) {
      G.tris = G.tris.filter((t) => Math.abs(S.nrm(I[t * 3])[1]) < 0.8);
      if (G.tris.length < 20) continue;
    }
    if (isBeyond(G) && G._c[2] < -5.6 && kk === K.BULB) continue;
    const n = G.tris.length,
      st = Math.max(1, Math.floor(n / 48)),
      L = [];
    let sl = 0;
    const dn = densityOf(G);
    if (dn) G.density = dn;
    for (let i = 0; i < n; i += st) {
      const t = G.tris[i] * 3,
        a = I[t] * GW,
        b = I[t + 1] * GW,
        c = I[t + 2] * GW;
      const x = d2(a, b),
        y = d2(b, c),
        z = d2(c, a),
        hi = Math.sqrt(Math.max(x, y, z)),
        lo = Math.sqrt(Math.min(x, y, z));
      L.push(
        hi,
        lo,
        dn
          ? dn(
              (F[a] + F[b] + F[c]) / 3,
              (F[a + 1] + F[b + 1] + F[c + 1]) / 3,
              (F[a + 2] + F[b + 2] + F[c + 2]) / 3,
              G.tris[i],
            )
          : 1,
      );
      sl += hi / Math.max(lo, hi * 0.05 + 1e-6);
    }
    G._len = L;
    G._w = (n / L.length) * 3;
    const boost = (BOOST[G.kind] || 1) >= 1.5;
    G.nmax = sl / (L.length / 3) > 3 && boost && imp > 0.6 && n < 1500 ? 8 : 16;
    if (G.kind === K.CAP || G.kind === K.LABEL) G.nmax = 8;
    let e = (G.edge * 1.1 * (1 + 1.2 * (1 - clamp((imp - 0.15) / 0.7)))) / dens;
    let cap = (CAP_[G.kind] || 40000) * (O.capK ?? 0.55) * (0.4 + 0.6 * Math.min(1, imp)) * (G._capK || 1);
    if (G._c[1] < 0.6 && G.kind !== K.TERRY && G.kind !== K.CLOTH && G.kind !== K.SACK) cap *= 0.5;
    if (G.kind === K.BOWL && G.g1[0] < 0.03) cap *= 0.4;
    if (G._stack) cap *= 0.6;
    if (G.kind === K.POT) cap *= G.g1[2] > 0.8 ? 1.9 : 0.6;
    if (G.kind === K.CAP) cap *= 1.2;
    if (G.kind === K.SHEET && G.g1[2] > 0.6) cap *= 1.6;
    if (G.kind === K.TOP && G._max > 0.6) cap *= 1.8;
    if (G.kind === K.SAUSAGE || G.kind === K.CHILLI) cap *= 1.5;
    if (isBeyond(G)) cap *= 1.6;
    for (let i = 0; i < 14 && cost(G, e) > cap; i++) e *= 1.12;
    if (G.kind === K.FRAME && cost(G, e) > cap * 4) continue;
    G.edge = e;
    kept.push(G);
  }
  let total = kept.reduce((s, G) => s + cost(G, G.edge), 0);
  for (let it = 0; it < 8 && total > budget; it++) {
    const k = Math.min(1.4, Math.sqrt(total / budget));
    for (const G of kept) G.edge *= G._imp > 0.8 ? 1 + (k - 1) * 0.5 : k * 1.05;
    total = kept.reduce((s, G) => s + cost(G, G.edge), 0);
  }
  const V0 = VIEWS[0];
  const foot = (G) => {
    const d = sub3(G._c, V0.e),
      z = dot3(d, V0.d),
      r = G._max * 0.5;
    if (z < 0.1 || Math.abs(dot3(d, V0.r)) > z * V0.k + r || Math.abs(dot3(d, V0.u)) > z * V0.k + r) return 0;
    return (((Math.hypot(...d) - r * 0.7) * 2 * V0.k) / 960) * 1000;
  };
  const MAIN = new Set([
    K.POT,
    K.TIN,
    K.BOWL,
    K.CROCK,
    K.BOTTLE,
    K.CAP,
    K.LABEL,
    K.SAUSAGE,
    K.CHILLI,
    K.TERRY,
    K.CLOTH,
    K.CARD,
    K.MEAT,
    K.ROPE,
    K.ENAMEL,
  ]);
  for (const G of kept) {
    const imp = G._imp,
      boost = (BOOST[G.kind] || 1) >= 1.5,
      heavy = G.tris.length > 1500 && !MAIN.has(G.kind) && G.kind !== K.SHEET && G.kind !== K.LID;
    const far = heavy ? 1.0 : boost && imp > 0.5 ? 2.6 : imp > 0.8 ? 2.0 : imp > 0.45 ? 1.4 : 1.0,
      near = boost && imp > 0.5 ? 0.42 : imp > 0.8 ? 0.38 : 0.28;
    G.at = [far, near];
    G.levels = 4;
    G._f = foot(G);
  }
  const HB = O.mainBudget ?? 85000;
  let spend = HB;
  const rangeFor = (G, f, l) => {
    const r = 2.3,
      near = f / r ** (l - 0.45);
    G.levels = l + 2;
    G.at = [near * r ** (l + 1), near];
  };
  const order = kept
    .filter(
      (G) =>
        G._f > 0 && MAIN.has(G.kind) && !isBeyond(G) && (G._c[1] > 0.6 || G.kind === K.TERRY || G.kind === K.CLOTH),
    )
    .sort((a, b) => b._raw * Math.sqrt(b._area + 0.01) - a._raw * Math.sqrt(a._area + 0.01));
  for (const G of order) {
    const c1 = cost(G, G.edge, 1);
    if (c1 < 14000 && HB - spend + c1 < HB * 0.65) {
      spend -= c1;
      rangeFor(G, G._f, 1);
      G._main = 1;
    }
  }
  for (const G of order) {
    if (G._main) continue;
    const c2 = cost(G, G.edge, 2);
    if (c2 <= spend) {
      spend -= c2;
      rangeFor(G, G._f, 2);
      G._main = 2;
    } else G.at = [Math.min(G.at[0], G._f * 0.9), Math.min(G.at[1], G._f * 0.2)];
  }
  kept.forEach((G, i) => {
    G.at = [G.at[0] * (O.far ?? 1), G.at[1] * (O.near ?? 1)];
    if (!G.whole) G.domain = 'goods' + i;
    G._cost = cost(G, G.edge);
    G._kept = true;
    G._i = i;
    if (
      (!MAIN.has(G.kind) && G.kind !== K.SHEET) ||
      G._max < 0.06 ||
      G._imp < 0.7 ||
      G.kind === K.ROPE ||
      G.kind === K.CAP ||
      (G.kind === K.CHILLI && G._max < 0.1)
    )
      G.noShadow = 1;
  });
  for (const G of kept)
    if (G._host) {
      if (G._host._kept) {
        G.at = G._host.at;
        G.levels = G._host.levels;
        G.amp = Math.max(G.amp, G._host.amp);
      } else G.g1 = [0, 0, 0, 0];
    }
  const rider = (G, tris, k) => {
    G.domain = 'goods' + G._i;
    kept.push({
      name: G.name + '-ride',
      tris,
      kind: G.kind + 32,
      edge: Math.max(G.edge * k, 0.005),
      amp: G.amp,
      err: G.err,
      whole: true,
      cell: 0.15,
      g0: G.g0,
      g1: G.g1,
      smooth: 0,
      fade: 0,
      shadow: 0,
      noShadow: 1,
      bump: 0.5,
      reach: 6,
      nmax: 16,
      at: G.at,
      levels: G.levels,
      domain: G.domain,
      _src: G,
      _merit: 0,
      _area: 0.001,
      _old: 0.01,
      _c: G._c,
      _max: G._max,
      _px: 0,
      _imp: G._imp,
      _cost: tris.length * 2,
    });
  };
  for (const G of kept.slice()) if (G._rim && G._rim.length) rider(G, G._rim, 1.5);
  for (const B of hosts) if (B.riders && B.G._kept) rider(B.G, B.riders, 2);
  const FL2 = new Array(16).fill(0);
  bake(kept, FL, FL2);
  out.length = 0;
  out.push(...kept);
  if (O.broad !== 0) {
    const BG = broadSelect(S, FL2, gain),
      mine = new Set();
    for (const G of BG) for (const t of G.tris) mine.add(t);
    const gone = new Set();
    for (const G of out) if (G.domain && G.tris.some((t) => mine.has(t))) gone.add(G.domain);
    const rest = out.filter((G) => !gone.has(G.domain) && !G.tris.some((t) => mine.has(t)) && !DROP.has(G.name));
    out.length = 0;
    out.push(...rest, ...BG);
  }
  FLOATS = new Float32Array(FL2);
  if (O.debug) return out;
  for (const G of out) {
    G.amp *= Math.max(1, gain);
    delete G._merit;
    delete G._area;
    delete G._old;
    delete G._c;
    delete G._max;
    delete G._px;
    delete G._imp;
    delete G._len;
    delete G._w;
    for (const k in G) if (k[0] === '_') delete G[k];
  }
  return out;
}

const RECIPES = {
  pot: [0, 0.25, 0.25, 1, 0, 0, 0, 0, 0, 0.35, 0.1, 0.05, 1, 0.002, 0, 0],
  tin: [0, 0.2, 0.2, 1, 0, 0, 0, 0, 0, 0.5, 0.25, 0.1, 1, 0.002, 0, 0],
  enamel: [0, 0.2, 0.2, 1, 0, 0, 0, 0, 0, 0.4, 0.1, 0.1, 1, 0.002, 0, 0],
  lid: [1, 0.4, 0.4, 1, 0.008, 0, 0, 0, -0.004, 0.3, 0, 0, 1, 0.003, 0, 0],
  sheet: [1, 0.6, 0.6, 1, 0, 0, 0, 0, 0, 0.35, 0.1, 0, 1, 0.004, 0, 0],
  box: [1, 0.5, 0.5, 1, 0.016, 0, -0.0006, 0, -0.008, 0.45, 0.15, 0.15, 1, 0.006, 0, 0],
  top: [1, 0.25, 0.25, 1, 0.012, 0, 0, 0, -0.006, 0.5, 0, -0.1, 1, 0.004, 0, 0],
  frame: [1, 0.2, 0.2, 1, 0.008, 0, 0, 0, -0.004, 0.45, 0.1, 0.1, 1, 0.003, 0, 0],
  tool: [1, 0.14, 0.14, 0, 0, 0, -0.0007, 0, 0.0003, 0.15, 0.05, 0, 1, 0.0005, 0, 0],
  iron: [1, 0.2, 0.2, 0, 0.002, 0, -0.0015, -0.001, -0.0003, 0.5, 0.15, 0.1, 1, 0.0012, 0, 0],
  cap: [0, 0.1, 0.1, 0, 0, 0, 0, 0, 0, 0.6, 0.3, 0, 1, 0.001, 0, 0],
  stopper: [1, 0.06, 0.06, 0, 0.0015, 0, 0, -0.0006, -0.0006, 0.3, 0.1, 0.2, 1, 0.0006, 0, 0],
  bowl: [0, 0.3, 0.2, 0, 0, 0, 0, 0, 0, 0.3, 0.1, 0, 1, 0.001, 0.009, 0.00045],
  crock: [0, 0.3, 0.25, 0, 0, 0, 0, 0, 0, 0.35, 0.12, 0, 1, 0.001, 0.012, 0.0007],
  glass: [0, 0.2, 0.2, 0, 0, 0, 0, 0, 0, 0.35, 0, 0, 1, 0.001, 0, 0],
  bottle: [0, 0.2, 0.2, 0, 0, 0, 0, 0, 0, 0.15, 0.04, 0, 0.3, 0.001, 0, 0],
  crate: [1, 0.4, 0.4, 1, 0.008, 0, 0, 0, -0.004, 0.35, 0.1, 0.1, 1, 0.003, 0, 0],
  label: [3, 0.16, 0.16, 0, 0.0006, 0.001, 0, 0, 0.0002, 0.5, 0.2, 0.1, 1, 0.001, 0.65, 0.055],
  card: [3, 0.25, 0.25, 0, 0.006, 0.002, 0, 0, -0.003, 0.45, 0.15, 0, 1, 0.002, 0.75, 0.07],
  pack: [1, 0.12, 0.12, 0, 0.002, 0.003, 0, 0, -0.0018, 0.45, 0.15, 0, 1, 0.0012, 0, 0],
  sausage: [2, 0.07, 0.13, 0, 0.004, 0.0028, -0.0016, 0.0015, -0.0024, 0.6, 0.4, 0.15, 0.4, 0.0015, 0, 0],
  chilli: [2, 0.05, 0.11, 0, 0.0035, 0.002, -0.0036, 0, -0.0004, 0.55, 0.4, 0.15, 0.4, 0.0015, 0.08, 0],
  garlic: [4, 0.1, 0.4, 0, 0.0015, 0.0018, 0, 0, -0.0012, 0.55, 0.2, 0, 0.5, 0.001, 7, 0.0035],
  onion: [4, 0.1, 0.4, 0, 0.002, 0.0008, 0, 0, -0.0012, 0.4, 0.2, 0, 0.5, 0.001, 9, 0.002],
  meat: [1, 0.12, 0.05, 0, 0.005, 0.0015, 0, 0, -0.003, 0.4, 0.25, 0, 0.7, 0.0015, 0, 0],
  root: [1, 0.2, 0.2, 0, 0.007, 0, -0.0015, 0, -0.003, 0.4, 0.2, 0, 1, 0.002, 0, 0],
  sauce: [1, 0.2, 0.2, 0, 0.001, 0, 0, 0.0035, -0.0013, 0.5, 0.3, -0.1, 1, 0.001, 0, 0],
  grain: [1, 0.14, 0.14, 0, 0.006, 0, 0, 0.0025, -0.0037, 0.55, 0.3, 0, 1, 0.0015, 0, 0],
  terry: [5, 0.24, 0.36, 0, 0, 0, 0, 0, 0, 0.55, 0.18, 0, 0.8, 0.002, 0.0018, 0.25],
  cloth: [5, 0.5, 0.8, 0, 0, 0, 0, 0, 0, 0.6, 0.2, 0, 1, 0.002, 0, 0],
  sack: [1, 0.8, 0.5, 0, 0.012, 0.012, 0, 0.001, -0.01, 0.55, 0.2, 0, 1, 0.005, 0, 0],
  rope: [2, 0.05, 0.1, 0, 0.0006, 0, 0, 0, -0.0003, 0.7, 0.4, 0, 0.4, 0.001, 0, 0],
  knot: [1, 0.04, 0.04, 0, 0, 0.0012, 0, 0, -0.0004, 0.4, 0.2, 0, 1, 0.0005, 0, 0],
  hose: [2, 0.05, 0.2, 0, 0, -0.0006, 0, 0, 0.0001, 0.4, 0.1, 0, 1, 0.0004, 0, 0],
  cured: [1, 0.12, 0.3, 0, 0.009, 0.006, -0.004, 0.0012, -0.0044, 0.6, 0.3, 0.1, 0.5, 0.002, 0.06, 0],
};

const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const knockF = (x) => {
  const t = clamp(1 - x);
  return t * t * (3 - 2 * t);
};
const dA = (a, b) => {
  const d = a - b + 0.5;
  return d - Math.floor(d) - 0.5;
};

function bakeForm(FL, kind, g0, g1) {
  const [cx, y0, cz, R] = g0,
    H = Math.max(g1[0], 0.01),
    sd = g1[1],
    g = g1[3],
    TAU = 2 * Math.PI,
    circ = TAU * R;
  const face = Math.atan2(-2.71 - cz, 0.68 - cx) / TAU + 0.5;
  let s = Math.floor(sd * 1e6) + 7;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const grid = new Float32Array(256),
    rim = new Float32Array(192);
  let inner = 0.4,
    scale = 0.005;
  const fill = (f) => {
    for (let j = 0; j < 8; j++) for (let i = 0; i < 32; i++) grid[j * 32 + i] = f(i / 32, j / 7);
  };
  const sgn = sd > 0.5 ? 1 : -1;
  if (kind === K.POT || kind === K.TIN || kind === K.ENAMEL || kind === K.RIM) {
    const tin = kind === K.TIN,
      A = Math.min(R * (tin ? (g1[2] > 0.5 ? 0.2 : 0.17) : 0.09), 0.016) * (kind === K.ENAMEL ? 0.6 : 1);
    scale = A;
    const Ks = [
      [face + sgn * (0.02 + 0.06 * rnd()), 0.35 + 0.3 * rnd(), 1],
      [face - sgn * (0.17 + 0.06 * rnd()), 0.4 + 0.35 * rnd(), 1],
      [face + 0.5 + (rnd() - 0.5) * 0.3, 0.3 + 0.45 * rnd(), 0.9],
      [face + sgn * (0.2 + 0.06 * rnd()), 0.2 + 0.25 * rnd(), 0.7],
    ].map(([a, y, k]) => {
      const rw = Math.max(Math.min(R * (0.6 + 0.3 * rnd()), 0.14), circ / 10);
      return {
        a,
        y: y * H,
        k: k * (0.75 + 0.35 * rnd()),
        rw,
        rh: Math.max(Math.min(rw * (0.8 + 0.5 * rnd()), H * 0.6), H / 4),
        sk: (rnd() - 0.5) * 0.8,
      };
    });
    const ba = face + sgn * (0.14 + 0.08 * rnd()),
      bwid = 0.1 + 0.05 * rnd();
    fill((a, t) => {
      let k = 0;
      for (const q of Ks) {
        const ex = (dA(a, q.a) * circ) / q.rw,
          ey = ((t - q.y / H) * H) / q.rh;
        k = Math.max(k, knockF(Math.hypot(ex + ey * q.sk, ey)) * q.k);
      }
      const bt = sstep(0.4, 1, t) ** 2;
      return (
        (-k * A -
          knockF(Math.abs(dA(a, ba)) / bwid) * bt * A * 1.1 +
          knockF(Math.abs(dA(a, ba + 0.45)) / 0.12) * bt * A * 0.4 +
          Math.sin((a * 2 + sd) * TAU) * A * 0.25 * sstep(0, 0.6, t)) *
        sstep(0, 0.12, t)
      );
    });
    for (let i = 0; i < 96; i++) rim[i * 2] = -knockF(Math.abs(dA(i / 96, ba)) / bwid) * A * 0.5;
  } else if (kind === K.BOWL || kind === K.CROCK) {
    const sc = clamp(R / 0.09, 0.6, 1.4),
      free = g1[2] > 1.5 ? 0.85 : g1[2] > 0.5 ? 0.3 : 1;
    inner = 0.35;
    scale = 0.04 * R;
    fill((a, t) => {
      const ph = (a + sd) * TAU;
      return (Math.sin(ph * 2) * 0.6 + Math.sin(ph * 3 + sd * 11) * 0.4) * 0.045 * R * free * sstep(0, 1, t);
    });
    const chips = [];
    if (rnd() > 0.2)
      chips.push([face + (rnd() - 0.5) * 0.36, (0.01 + 0.01 * rnd()) * sc, (0.004 + 0.005 * rnd()) * sc]);
    if (rnd() > 0.6) chips.push([face + 0.3 + rnd() * 0.4, (0.01 + 0.01 * rnd()) * sc, (0.004 + 0.004 * rnd()) * sc]);
    for (let i = 0; i < 96; i++) {
      const a = i / 96,
        ph = (a + sd) * TAU;
      rim[i * 2] = (Math.sin(ph * 3 + sd * 5) * 0.6 + Math.sin(ph * 5 + 1) * 0.4) * 0.04 * R * free;
      for (const [ca, w, d] of chips) {
        const x = (dA(a, ca) * circ) / Math.max(w, circ / 60);
        if (Math.abs(x) < 1) rim[i * 2 + 1] = Math.max(rim[i * 2 + 1], Math.sqrt(1 - x * x) * d * (0.85 + 0.3 * rnd()));
      }
    }
  } else if (kind === K.BOTTLE) {
    inner = -1;
    scale = 0.0022;
    grid.set([
      (face + 0.08 + (sd - 0.5) * 0.1 + 1) % 1,
      (0.45 + 0.1 * sd) * H,
      Math.min(0.016, R * 0.6),
      Math.min(0.02, H * 0.2),
    ]);
  }
  const idx = FL.length;
  FL.push(cx, y0, cz, R, H, g, inner, scale);
  for (const v of grid) FL.push(v);
  for (const v of rim) FL.push(v);
  return idx;
}

function bake(groups, OLD, FL) {
  const RI = {};
  for (const k in RECIPES) {
    RI[k] = FL.length;
    FL.push(...RECIPES[k]);
  }
  const forms = new Map();
  const formOf = (kind, g0, g1) => {
    const key = kind + ':' + g0.join() + g1[1];
    let i = forms.get(key);
    if (i === undefined) forms.set(key, (i = bakeForm(FL, kind, g0, g1)));
    return i;
  };
  const head = (g0, H) => {
    const i = FL.length;
    FL.push(g0[0], g0[1], g0[2], g0[3], Math.max(H, 0.004), 1, 0.4, 1);
    return i;
  };
  const done = new Map();
  for (const G of groups) {
    const rider = G.kind >= 32,
      k = G.kind & 31,
      a = G.g0,
      b = G.g1,
      name = KNAME[k];
    let rc = RI[name] ?? RI.tool,
      fr = -1,
      g0 = [0, 0, 0, 0],
      sd = 0.5,
      g = 1,
      kind = G.kind;
    const src = G._src || G;
    if (rider && done.has(src)) {
      const d = done.get(src);
      G.g0 = d.g0;
      G.g1 = d.g1;
      G.kind = d.kind | 32;
      continue;
    }
    switch (k) {
      case K.POT:
      case K.TIN:
      case K.ENAMEL:
      case K.RIM:
        sd = b[1];
        g = b[3];
        if (a[3] < 0) {
          rc = RI.box;
          kind = K.CRATE;
          g0 = [a[1], b[0], 0, 0];
          break;
        }
        fr = formOf(k, a, b);
        kind = k === K.RIM ? K.POT : k;
        if (k === K.RIM) rc = RI.pot;
        g0 = [fr, k === K.POT ? b[2] : 0, k === K.ENAMEL ? 1 : k === K.TIN && b[2] > 0.5 ? 1 : 0, 0];
        break;
      case K.BOWL:
      case K.CROCK:
      case K.BOTTLE:
        sd = b[1];
        g = b[3];
        fr = formOf(k, a, b);
        g0 = [fr, 0, 0, 0];
        break;
      case K.LID:
        sd = b[1];
        g = b[3] * (b[2] > 0.5 ? 0.6 : 1);
        g0 = [a[0], a[2], a[3], 0];
        break;
      case K.CAP:
        sd = b[1];
        g = b[3];
        if (b[2] >= 2) {
          rc = RI.stopper;
          kind = K.TOOL;
          g0 = [a[1], b[0], 0, 0];
          if (b[2] === 3) g = 0.3 * b[3];
          break;
        }
        g0 = [head(a, b[0]), 0, 0, 0];
        if (b[2] === 1) g *= 0.7;
        break;
      case K.GLASS:
        sd = b[1];
        g = b[3];
        g0 = [head(a, b[0]), (sd * 7) % 1 < 0.3 ? 5 : b[2] > 1.8 ? 0.55 : 0.72, 0, 0];
        break;
      case K.SHEET:
        sd = 0.37;
        g = b[3];
        g0 = [a[0], a[1] - a[0], a[3] > 0.5 ? 0 : b[2], a[3] > 1.5 || (a[3] > 0.5 && b[2] < 0.5) ? 1 : 0];
        break;
      case K.TOP:
        sd = a[3];
        g = b[3];
        g0 = [a[0] - 0.05, 0.05, 0, 0];
        break;
      case K.FRAME:
        sd = b[1];
        g = b[3];
        g0 = [0, 1, 0, 0];
        break;
      case K.TOOL:
      case K.IRON:
      case K.CRATE:
      case K.MEAT:
      case K.ROOT:
      case K.SAUCE:
      case K.GRAIN:
      case K.SACK:
        sd = k === K.IRON || k === K.CRATE || k === K.GRAIN ? b[1] : b[0];
        g = b[3];
        g0 = [0, 1, 0, 0];
        if (k === K.ROOT && b[1] > 0.5) g *= 0.4;
        if (k === K.CRATE && b[2] > 2.5) g *= 0.3;
        break;
      case K.PACK:
        sd = a[1];
        g = a[2];
        g0 = [0, 1, 0, 0];
        break;
      case K.LABEL:
      case K.CARD: {
        const o = OLD.slice(a[0], a[0] + 16),
          i = FL.length;
        sd = a[1];
        g = a[2];
        if (o[12] > 0.5) {
          FL.push(
            o[9],
            o[10],
            o[11],
            1,
            o[14],
            o[15],
            o[13],
            Math.max(o[15] * o[13], 0.005),
            0,
            0,
            0,
            Math.max(o[7], 0.005),
            0,
            0,
            0,
            0,
          );
          if (b[3]) fr = formOf(b[1], OLD.slice(b[0], b[0] + 4), OLD.slice(b[0] + 4, b[0] + 8));
          g0 = [i, o[0], (sd * 57) % 1 > 0.12 ? 1 : 0, (o[1] > 0.5 ? 1 : 0) + (a[3] > 0.5 ? 2 : 0)];
        } else {
          const U = o.slice(3, 6),
            V = o.slice(6, 9),
            lu = Math.hypot(...U),
            lv = Math.hypot(...V);
          FL.push(
            o[0],
            o[1],
            o[2],
            0,
            U[0] / lu,
            U[1] / lu,
            U[2] / lu,
            lu,
            V[0] / lv,
            V[1] / lv,
            V[2] / lv,
            lv,
            o[9],
            o[10],
            o[11],
            0,
          );
          g0 = [i, sd > 0.5 ? 1 : 0, 1, 0];
        }
        break;
      }
      case K.SAUSAGE:
      case K.CHILLI:
      case K.ROPE:
      case K.HOSE:
        sd = b[1];
        g = b[3];
        if (b[0] > 1.5) {
          rc = RI.knot;
          kind = K.TOOL;
          g0 = [0, 1, 0, 0];
          break;
        }
        g0 = a.slice();
        if (b[0] > 0.5) kind |= 64;
        break;
      case K.BULB:
        sd = b[0];
        g = b[3];
        rc = b[1] > 0.5 ? RI.garlic : RI.onion;
        g0 = a.slice();
        break;
      case K.CURED:
        sd = b[0];
        g = b[3];
        g0 = [a[1], a[3], clamp(b[1] / 0.04, 0.6, 1.6), 0];
        break;
      case K.TERRY:
      case K.CLOTH: {
        const o = OLD.slice(b[0], b[0] + 16),
          i = FL.length,
          fl = o[7],
          N = o.slice(4, 7);
        sd = o[13];
        g = o[14];
        let A = nrm3([-N[2], 0, N[0]]);
        const lying = fl & 4;
        if (Math.hypot(N[0], N[2]) < 0.2) A = [Math.cos(sd * 6), 0, Math.sin(sd * 6)];
        const H = Math.max(o[12], 0.05);
        FL.push(
          o[0],
          o[1],
          o[2],
          o[3],
          N[0],
          N[1],
          N[2],
          lying ? 0.85 : fl & 8 ? 0.7 : 0.1,
          o[8],
          o[11] - H / 2,
          o[10],
          H,
          A[0],
          A[1],
          A[2],
          lying ? 1 : 0,
        );
        g0 = [i, o[15], lying ? 1 : 0, fl & 1];
        break;
      }
    }
    G.g0 = g0;
    G.g1 = [rc, fr, sd, g];
    G.kind = kind;
    done.set(G, { g0, g1: G.g1, kind });
  }
}

function goodsLayers() {
  const N = 256,
    M = 1024,
    Q = M / N;
  let s = 12345;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const lattice = (n) => Float32Array.from({ length: n * n }, rnd);
  const octave = (out, nx, ny, amp, warp, wa) => {
    const L = lattice(Math.max(nx, ny)),
      W = Math.max(nx, ny);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        let u = x / N,
          v = y / N;
        if (warp) {
          u += (warp[i] - 0.5) * wa;
          v += (warp[(i + 97777) % (N * N)] - 0.5) * wa;
        }
        const fx = (u + 4) * nx,
          fy = (v + 4) * ny,
          ix = Math.floor(fx),
          iy = Math.floor(fy);
        let tx = fx - ix,
          ty = fy - iy;
        tx = tx * tx * (3 - 2 * tx);
        ty = ty * ty * (3 - 2 * ty);
        const x0 = ix % nx,
          x1 = (ix + 1) % nx,
          y0 = (iy % ny) * W,
          y1 = ((iy + 1) % ny) * W;
        const a = L[y0 + x0] + (L[y0 + x1] - L[y0 + x0]) * tx,
          b = L[y1 + x0] + (L[y1 + x1] - L[y1 + x0]) * tx;
        out[i] += (a + (b - a) * ty) * amp;
      }
  };
  const fbm = (n, o, warp, wa, ny = n) => {
    const f = new Float32Array(N * N);
    let a = 1,
      t = 0;
    for (let k = 0; k < o; k++) {
      octave(f, n << k, ny << k, a, warp, wa);
      t += a;
      a *= 0.5;
    }
    let lo = 9,
      hi = -9;
    for (let i = 0; i < f.length; i++) {
      lo = Math.min(lo, f[i]);
      hi = Math.max(hi, f[i]);
    }
    for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) / (hi - lo);
    return f;
  };
  const cells = (n, warp, wa, fn) => {
    const P = Float32Array.from({ length: n * n * 3 }, rnd),
      out = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        let u = (x / N) * n,
          v = (y / N) * n;
        if (warp) {
          u += (warp[i] - 0.5) * wa;
          v += (warp[(i + 51731) % (N * N)] - 0.5) * wa;
        }
        const ix = Math.floor(u),
          iy = Math.floor(v);
        let d1 = 9,
          d2 = 9,
          id = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const cx = ix + a,
              cy = iy + b,
              j = ((((cy % n) + n) % n) * n + (((cx % n) + n) % n)) * 3;
            const dx = cx + P[j] - u,
              dy = cy + P[j + 1] - v,
              d = dx * dx + dy * dy;
            if (d < d1) {
              d2 = d1;
              d1 = d;
              id = P[j + 2];
            } else if (d < d2) d2 = d;
          }
        out[i] = fn(Math.sqrt(d1), Math.sqrt(d2), id, i);
      }
    return out;
  };
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const stamp = (out, count, r0, r1, fn) => {
    for (let k = 0; k < count; k++) {
      const cx = rnd() * N,
        cy = rnd() * N,
        r = (r0 + (r1 - r0) * rnd()) * N,
        id = rnd(),
        R = Math.ceil(r * 1.3);
      for (let y = -R; y <= R; y++)
        for (let x = -R; x <= R; x++) {
          const px = Math.floor(cx) + x,
            py = Math.floor(cy) + y,
            i = (((py % N) + N) % N) * N + (((px % N) + N) % N);
          out[i] = fn(out[i], Math.hypot(px - cx, py - cy) / r, id, i);
        }
    }
  };
  const broad = fbm(4, 3),
    warp = fbm(3, 2),
    w1 = fbm(6, 2, warp, 0.35);
  const wr = w1.map((v) => {
    const r = 1 - Math.abs(v * 2 - 1);
    return r * r;
  });
  const cell = cells(8, warp, 1.6, (a, b, id) => ss(0, 0.7, b - a) * (0.55 + 0.45 * id));
  const tuft = cells(20, broad, 1.0, (a, b, id) => {
    const t = Math.max(0, 1 - (a * 1.3) ** 2);
    return t * t * (0.5 + 0.5 * id);
  });
  const knock = new Float32Array(N * N).fill(0.5);
  stamp(knock, 9, 0.07, 0.13, (o, d, id) => {
    const t = Math.max(0, 1 - d * d);
    return Math.min(o, 0.5 - t * t * (0.25 + 0.25 * id));
  });
  const c1 = fbm(4, 3, warp, 0.2, 3),
    c2 = cells(12, c1, 2.0, (a, b, id) => ss(0, 0.3, b - a) * (0.6 + 0.4 * id));
  const crust = c1.map((v, i) => Math.min(1, v * 0.65 + c2[i] * 0.35 * (0.4 + 0.6 * v)));
  const chip = new Float32Array(N * N);
  stamp(chip, 40, 0.012, 0.035, (o, d, id, i) =>
    Math.max(o, (1 - ss(0.7, 1.0, d + (wr[i] - 0.3) * 0.8 + (tuft[i] - 0.3) * 0.3)) * (0.3 + 0.7 * id)),
  );
  const streak = new Float32Array(N * N);
  for (let k = 0; k < 22; k++) {
    const cx = rnd() * N,
      cy = rnd() * N,
      len = (0.15 + 0.4 * rnd()) * N,
      wd = 1.8 + 2 * rnd(),
      ph = rnd() * 6;
    for (let y = 0; y < len; y++) {
      const t = y / len,
        w = wd * (1 - 0.4 * t) + wd * 0.5 * Math.max(0, 1 - Math.abs(t - 0.95) * 20),
        mx = cx + Math.sin(y * 0.1 + ph);
      for (let x = -5; x <= 5; x++) {
        const px = Math.floor(mx) + x,
          d = (px - mx) / w;
        if (Math.abs(d) >= 1) continue;
        const i = ((Math.floor(cy) + y) % N) * N + (((px % N) + N) % N);
        streak[i] = Math.max(streak[i], Math.sqrt(1 - d * d) * ss(0, 0.08, t) * (1 - ss(0.96, 1, t)));
      }
    }
  }
  const pack = (C) => {
    const o = new Uint8Array(M * M * 4),
      row = new Float32Array(N * 4);
    for (let y = 0; y < M; y++) {
      const y0 = (y / Q) | 0,
        y1 = ((y0 + 1) % N) * N,
        r0 = y0 * N,
        fy = (y % Q) / Q;
      for (let c = 0; c < 4; c++) {
        const f = C[c];
        for (let x = 0; x < N; x++) row[x * 4 + c] = (f[r0 + x] + (f[y1 + x] - f[r0 + x]) * fy) * 255;
      }
      let w = y * M * 4;
      for (let x = 0; x < N; x++) {
        const a = x * 4,
          b = ((x + 1) % N) * 4;
        for (let k = 0; k < Q; k++) {
          const t = k / Q;
          for (let c = 0; c < 4; c++) o[w++] = row[a + c] + (row[b + c] - row[a + c]) * t + 0.5;
        }
      }
    }
    return o;
  };
  return [pack([broad, wr, cell, tuft]), pack([knock, crust, chip, streak])];
}

const EYE = { front: [2, 1.5, -2.2], side: [-1.5, 1.4, -0.9], near: [0.68, 1.78, -2.71], high: [-1.01, 2.02, -1.43] };
const BROAD = [
  ['c', [-1.32, 0.61, -2.43], [0.14, 0.2, 0.22], { cam: 'side', n: [-1, 0, 0], k: 0.9, boost: 2, hold: 0.2, con: 1.8 }],
  ['c', [-1.09, 0.65, -3.23], [0.14, 0.2, 0.08], { cam: 'side', n: [0, 0, 1] }],
  [
    'c',
    [-2.08, 0.77, -4.59],
    [0.22, 0.16, 0.17],
    { cam: 'near', k: 0.8, boost: 1.5, n: [0.5, 0.25, 0.85], hem: 0.5, con: 1.6, hold: 0.1, ph: 0.6, nf: 3 },
  ],
  ['c', [-2.77, 1.29, -4.54], [0.12, 0.23, 0.12], { cam: 'near', free: 1 }],
  ['c', [-2.47, 0.65, -4.28], [0.1, 0.17, 0.08], { cam: 'near' }],
  ['c', [-0.52, 0.72, -3.97], [0.13, 0.13, 0.18], { cam: 'side' }],
  ['c', [-1.35, 1.37, -4.57], [0.09, 0.17, 0.07], { cam: 'side', free: 1 }],
  ['c', [-3.16, 0.76, -5.24], [0.13, 0.15, 0.2], { cam: 'near' }],
  ['s', [-1.5, 0.3, -5.8], [0.22, 0.32, 0.2], { cam: 'high', top: 1, k: 1.2, boost: 1.5 }],
  ['s', [-3.32, 0.27, -4.51], [0.36, 0.13, 0.28], { cam: 'front', top: 1 }],
  ['s', [-4.52, 0.65, -3.94], [0.38, 0.12, 0.33], { cam: 'front', top: 1, k: 1.5, boost: 1.5 }],
  ['s', [-2.01, 0.24, -6.25], [0.22, 0.26, 0.21], { cam: 'high', top: 0.6, k: 0.9, boost: 1.5 }],
  ['s', [-2.16, 0.25, -6.34], [0.24, 0.27, 0.21], { cam: 'high', top: 0.4, k: 0.7 }],
  ['s', [-2.11, 0.4, -6.6], [0.24, 0.27, 0.22], { cam: 'high', top: 0.8, k: 1.1, boost: 2 }],
  ['s', [-3.39, 0.1, -4.47], [0.21, 0.12, 0.33], { cam: 'near' }],
  ['s', [-3.57, 0.22, -4.05], [0.23, 0.25, 0.24], { cam: 'front', merge: 1 }],
  ['s', [-4.86, 0.25, -4.37], [0.22, 0.27, 0.24], { cam: 'front', top: 1 }],
  ['v', [-1.6, 0.43, -4.98], [0.2, 0.35, 0.2], { cam: 'high', k: 1.15, cyl: 1, boost: 2.5, sg: 1 }],
  ['v', [-2.03, 0.37, -4.71], [0.19, 0.2, 0.19], { cam: 'near', box: 1 }],
  ['v', [-1.09, 0.37, -2.92], [0.15, 0.2, 0.15], { cam: 'side', box: 1 }],
  ['v', [-2.57, 1.01, -4.6], [0.08, 0.17, 0.08], { cam: 'near', cyl: 1 }],
  ['v', [-4.76, 0.97, -4.58], [0.21, 0.18, 0.22], { cam: 'front' }],
  ['v', [-5.62, 0.35, -7.12], [0.19, 0.34, 0.19], { cam: 'front', cyl: 1 }],
  ['v', [-4.6, 0.95, -5.17], [0.15, 0.16, 0.15], { cam: 'front' }],
  ['w', [-3.77, 2.06, -3.506], [0.08, 0.2, 0.18], { cam: 'front', boost: 1.5 }],
];

function broadSelect(S, FL, gain) {
  const { F, I, U } = S,
    M = S.MAT;
  const fam = new Int8Array(256).fill(-1);
  fam[M.cloth] = 1;
  fam[M.sack] = 2;
  fam[M.iron] = 12;
  for (const m of [M.steel, M.alu, M.galv, M.paint, M.enamel, M.brass]) fam[m] = 3;
  for (const m of [M.label, M.food, M.liquid, M.paper, M.tape, M.plain, M.grain, M.rubber, M.plastic])
    fam[m] = 4 + (m % 8);
  const T = BROAD.map(([c, p, h, o]) => ({
    c,
    p,
    o,
    fam: c === 'c' ? 1 : c === 's' ? 2 : c === 'w' ? 12 : 3,
    lo: p.map((v, a) => v - h[a]),
    hi: p.map((v, a) => v + h[a]),
    L: [],
  }));
  const pad = 0.12;
  for (const ch of S.chunks || []) {
    if (ch.kind > 2 || ch.kind === 1 || ch.far) continue;
    const hit = T.filter((B) => ![0, 1, 2].some((a) => ch.hi[a] < B.lo[a] - pad || ch.o[a] > B.hi[a] + pad));
    if (!hit.length) continue;
    for (let t = ch.i0 / 3, e = (ch.i0 + ch.ni) / 3; t < e; t++) {
      const v = I[t * 3] * GW,
        f = fam[U[v + 6] >>> 24];
      if (f < 0 || S.taken[t]) continue;
      const x = F[v],
        y = F[v + 1],
        z = F[v + 2];
      for (const B of hit)
        if (
          (f === B.fam || (f >= 4 && f < 12 && B.fam >= 2 && B.fam <= 3)) &&
          x > B.lo[0] - pad &&
          x < B.hi[0] + pad &&
          y > B.lo[1] - pad &&
          y < B.hi[1] + pad &&
          z > B.lo[2] - pad &&
          z < B.hi[2] + pad
        )
          B.L.push(t);
    }
  }
  const used = new Set(),
    groups = [];
  const inside = (P, B, pd) => [0, 1, 2].every((a) => P.lo[a] > B.lo[a] - pd && P.hi[a] < B.hi[a] + pd);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const B of T)
    B.P = split(S, B.L, fam)
      .map((P) => measure(S, P))
      .filter((P) => inside(P, B, pad - 0.005));
  for (const B of T) {
    const C = B.P.filter((P) => fam[P.mat] === B.fam && P.max > 0.1);
    const C2 = C.filter((P) => inside(P, B, 0.02));
    B.main = (C2.length ? C2 : C).sort((a, b) => b.area - dist(b.c, B.p) - (a.area - dist(a.c, B.p)))[0];
    if (B.main) used.add(B.main.tris[0]);
  }
  const owner = new Map(),
    best = new Map();
  for (const B of T)
    if (B.c === 's' && B.main)
      for (const Q of B.P) {
        if (Q.mat !== M.label || !inBox(Q.c, B.main, 0.04)) continue;
        const q = S.pos(I[Q.tris[Q.tris.length >> 1] * 3]);
        let d = 1e9;
        const mt = B.main.tris;
        for (let i = 0; i < mt.length; i++) {
          const v = I[mt[i] * 3] * GW;
          d = Math.min(d, (F[v] - q[0]) ** 2 + (F[v + 1] - q[1]) ** 2 + (F[v + 2] - q[2]) ** 2);
        }
        if (d < (best.get(Q.tris[0]) ?? 1e9)) {
          best.set(Q.tris[0], d);
          owner.set(Q.tris[0], B);
        }
      }
  T.forEach((B, bi) => {
    const P = B.main;
    if (!P) return;
    shape(S, P);
    const o = B.o,
      eye = EYE[o.cam],
      k = (o.k || 1) * gain;
    let tris = P.tris.slice(),
      area = P.area;
    const ride = [];
    const box = { lo: P.lo.slice(), hi: P.hi.slice() };
    const grow = (Q) => {
      for (let a = 0; a < 3; a++) {
        box.lo[a] = Math.min(box.lo[a], Q.lo[a]);
        box.hi[a] = Math.max(box.hi[a], Q.hi[a]);
      }
    };
    const take = (Q, L) => {
      if (used.has(Q.tris[0])) return;
      used.add(Q.tris[0]);
      for (const t of Q.tris) L.push(t);
    };
    for (const Q of B.P) {
      if (Q === P || used.has(Q.tris[0])) continue;
      const same = fam[Q.mat] === B.fam;
      if (B.c === 'c') {
        if (same && inside(Q, P, 0.03)) {
          take(Q, tris);
          area += Q.area;
        }
      } else if (B.c === 'w') {
        if (same && inside(Q, B, 0.01)) take(Q, tris);
      } else if (B.c === 's') {
        if (same && (o.merge ? inside(Q, B, 0.01) : inside(Q, P, 0.02))) {
          take(Q, tris);
          area += Q.area;
          grow(Q);
        } else if (Q.mat === M.label && owner.get(Q.tris[0]) === B) {
          const sb = substrate((Q.uv[0] + Q.uv[2]) / 2, (Q.uv[1] + Q.uv[3]) / 2, Q.aux);
          if (sb === 2) {
            take(Q, tris);
            area += Q.area;
          }
        }
      } else {
        const d = Math.hypot(Q.c[0] - P.c[0], Q.c[2] - P.c[2]);
        if (o.cyl && Q.c[1] > P.hi[1] - 0.01) continue;
        if (same && inside(Q, P, 0.025)) {
          take(Q, tris);
          area += Q.area;
          if (!o.cyl) grow(Q);
        } else if (inside(Q, P, 0.02) && (Q.mat === M.label || Q.mat === M.paper || Q.mat === M.tape)) {
          take(Q, tris);
          area += Q.area;
        } else if (inside(Q, P, 0.02) && (Q.mat === M.food || Q.mat === M.liquid || Q.mat === M.plain)) take(Q, ride);
        else if (
          same &&
          !o.cyl &&
          !o.box &&
          d > P.R * 0.8 &&
          Q.max < P.R * 1.2 &&
          Q.lo[1] > P.lo[1] &&
          Q.hi[1] < P.hi[1] + 0.01
        )
          take(Q, ride);
      }
    }
    const c = box.lo.map((v, a) => (v + box.hi[a]) / 2),
      sz = box.lo.map((v, a) => box.hi[a] - v),
      sd = hash3(c);
    let s = Math.floor(sd * 1e6) + 3;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const rec = FL.length,
      face = Math.atan2(eye[2] - c[2], eye[0] - c[0]),
      dist0 = dist(eye, c);
    let kind, D;
    const cap = (o.boost || 1) * (B.c === 'v' || B.c === 'w' ? 3500 : 4800);
    const edge = clamp(Math.max(dist0 * 0.0025, Math.sqrt((area * 6) / cap)), 0.008, 0.025);
    if (B.c === 'c') {
      kind = 128;
      let n = o.n || P.ax[2];
      const lying = Math.abs(n[1]) > 0.45;
      n = o.n ? nrm3(n) : lying ? n : nrm3([n[0], 0, n[2]]);
      if (dot3(n, sub3(eye, c)) < 0) n = n.map((x) => -x);
      if (lying && n[1] < 0) n = n.map((x) => -x);
      const A = nrm3([-n[2], 0, n[0]]);
      let lo = 1e9,
        hi = -1e9;
      for (let i = 0; i < tris.length; i += 3) {
        const v = I[tris[i] * 3] * GW,
          u = (F[v] - c[0]) * A[0] + (F[v + 2] - c[2]) * A[2];
        lo = Math.min(lo, u);
        hi = Math.max(hi, u);
      }
      const W = Math.max(hi - lo, 0.1),
        H = Math.max(o.cut ? box.hi[1] - o.cut : sz[1], 0.1);
      D = clamp(Math.min(W, H) * 0.14 + 0.012, 0.03, 0.065);
      FL.push(
        c[0],
        c[1],
        c[2],
        W,
        A[0],
        A[1],
        A[2],
        H,
        n[0],
        n[1],
        n[2],
        D,
        box.hi[1],
        o.free ? 0.45 : 0.05,
        lying ? 0.6 : 0,
        o.cut ? -1 : o.free ? 1 : 0.3,
      );
    } else if (B.c === 's') {
      kind = 129;
      const H = sz[1],
        hx = sz[0] / 2,
        hz = sz[2] / 2,
        flat = H < Math.min(sz[0], sz[2]) * 0.7;
      D = clamp(Math.min(H, sz[0], sz[2]) * 0.18, 0.03, 0.055);
      const sg = rnd() > 0.5 ? 1 : -1;
      FL.push(
        c[0],
        box.lo[1],
        c[2],
        Math.max(hx, hz),
        H,
        D,
        hx,
        hz,
        face,
        face + sg * (0.7 + 0.5 * rnd()),
        rnd() * 6,
        o.top || 0,
        flat ? 1 : 0,
        sg,
        0,
        0,
      );
    } else if (B.c === 'w') {
      kind = 131;
      D = 0.03;
      let n = P.ax[2];
      if (dot3(n, sub3(eye, c)) < 0) n = n.map((x) => -x);
      const U1 = nrm3(crs3([0, 1, 0], n)),
        V1 = crs3(n, U1);
      FL.push(
        c[0],
        c[1],
        c[2],
        Math.max(P.ext[0], P.ext[1]) / 2,
        U1[0],
        U1[1],
        U1[2],
        D,
        V1[0],
        V1[1],
        V1[2],
        0,
        n[0],
        n[1],
        n[2],
        0,
      );
    } else {
      kind = 130;
      const R = o.box ? (sz[0] + sz[2]) / 4 : Math.max(sz[0], sz[2]) / 2,
        H = o.cyl ? sz[1] * 0.9 : sz[1];
      D = clamp(R * 0.24, 0.016, 0.04);
      const sg0 = rnd() > 0.5 ? 1 : -1,
        sg = o.sg || sg0,
        w = R * 0.95,
        h = Math.min(H * 0.45, R * 1.15);
      FL.push(
        c[0],
        box.lo[1],
        c[2],
        R,
        H,
        D,
        o.box ? 0.3 : 0.55,
        o.box ? 1 : 0,
        o.cyl ? 1 : 0,
        0,
        0,
        0,
        face + sg * (1.15 + 0.15 * rnd()),
        0.6 + 0.1 * rnd(),
        w,
        h,
        face - sg * ((o.sg ? 0.2 : 0.75) + 0.2 * rnd()),
        (o.sg ? 0.72 : 0.45) + 0.1 * rnd(),
        w * 0.9,
        h * 0.85,
        face + sg * ((o.sg ? 1.2 : 0.1) + 0.3 * rnd()),
        0.25 + 0.1 * rnd(),
        w * 0.8,
        h * 0.7,
        face + sg * (0.7 + 0.5 * rnd()),
        0.8,
        o.cyl ? 0 : D * 0.7,
        0,
      );
    }
    const amp = D * 1.6 * Math.max(k, 1);
    const fx = Math.cos(face),
      fz = Math.sin(face);
    const density =
      B.c === 'c' || B.c === 'w'
        ? undefined
        : (x, y, z, t) => {
            const dx = x - c[0],
              dz = z - c[2],
              r = Math.hypot(dx, dz) || 1e-6,
              n = S.nrm(I[t * 3]);
            if (n[1] < -0.7 && y < box.lo[1] + sz[1] * 0.3) return 4;
            if ((dx * fx + dz * fz) / r < -0.5) return 3;
            if (B.c === 'v' && (n[0] * dx + n[2] * dz) / r < -0.3) return 2.5;
            return 1;
          };
    const G = {
      name: 'b-' + (B.c === 'c' ? 'cloth' : B.c === 's' ? 'sack' : 'pot'),
      tris,
      kind,
      edge,
      amp,
      err: 0.4,
      whole: true,
      cell: 0.3,
      g0: [rec, o.ph ?? sd, k, 0],
      g1: [o.hem ?? 1, o.con ?? 1.5, o.hold ?? 0, o.nf || 0],
      smooth: B.c === 'v' && !o.box ? 0.5 : 0,
      fade: 0,
      shadow: B.c === 'c' ? 0.9 : B.c === 's' ? 0.6 : 0.5,
      bump: B.c === 'v' ? 1.0 : 1.2,
      reach: 14,
      nmax: 16,
      broad: true,
      at: o.cam === 'side' ? [10, 2] : [12, 3],
      levels: 3,
      density,
      domain: 'goodsb' + bi,
    };
    groups.push(G);
    if (ride.length)
      groups.push({
        ...G,
        name: 'b-ride',
        tris: ride,
        g0: [rec, sd, k, 1],
        edge: edge * 2.5,
        smooth: 0,
        shadow: 0,
        bump: 0.6,
      });
  });
  return groups;
}

const DROP = new Set([
  'tool',
  'frame',
  'crate',
  'top',
  'glass',
  'grain',
  'sauce',
  'rope',
  'meat',
  'cap',
  'card',
  'pack',
  'sheet',
  'lid',
]);

let LAYERS = null;
export default {
  name: 'goods',
  order: 20,
  select,
  async data() {
    return { floats: FLOATS, layers: (LAYERS ||= goodsLayers()) };
  },
  wgsl: /* wgsl */ `
const goods_TAU: f32 = 6.2831853;
fn goods_bell(x: f32) -> f32 { let t = lsat(1.0 - x * x); return t * t; }
fn goods_v4(i: u32) -> vec4f { return vec4f(goods_f(i), goods_f(i + 1u), goods_f(i + 2u), goods_f(i + 3u)); }

//
//
fn goods_form(rec: u32, p: vec3f) -> mat2x4f {
  let c = goods_v4(rec); let m = goods_v4(rec + 4u);
  let d = p.xz - c.xz; let r = max(length(d), 1e-5);
  let a = atan2(d.y, d.x) / goods_TAU + 0.5;
  let t = lsat((p.y - c.y) / m.x);
  let fx = a * 32.0; let ix = u32(fx) % 32u; let jx = (ix + 1u) % 32u; let wx = fract(fx);
  let fy = t * 7.0; let iy = min(u32(fy), 6u); let wy = fy - f32(iy);
  let b = rec + 8u + iy * 32u;
  var v = mix(mix(goods_f(b + ix), goods_f(b + jx), wx), mix(goods_f(b + 32u + ix), goods_f(b + 32u + jx), wx), wy);
  var fade = m.z;
  if (m.z < 0.0) { //
    let q = goods_v4(rec + 8u); fade = 0.3;
    v = -m.w * goods_bell(length(vec2f((fract(a - q.x + 0.5) - 0.5) * goods_TAU * c.w / q.z, (t * m.x - q.y) / q.w)));
  }
  let gx = a * 96.0; let kx = (u32(gx) % 96u) * 2u; let kn = (kx + 2u) % 192u; let rb = rec + 264u; let wg = fract(gx);
  let wave = mix(goods_f(rb + kx), goods_f(rb + kn), wg);
  let bite = mix(goods_f(rb + kx + 1u), goods_f(rb + kn + 1u), wg);
  let wm = lss(fade, fade + 0.4, r / c.w) * m.y;
  let top = (1.0 - t) * m.x;
  let dy = wave * lss(0.5, 1.0, t) - max(bite - top, 0.0) * 0.85;
  return mat2x4f(vec4f(vec3f(d.x / r * v, dy, d.y / r * v) * wm, v / m.w * m.y), vec4f(lsat((bite * 1.5 - top) / 0.002) * step(0.0005, bite), 0.0, 0.0, 0.0));
}

//
//
//
fn goods_folds(u: f32, sd: f32) -> f32 {
  let w = u + 0.3 * sin(u * 1.7 + sd * 17.0) + 0.1 * sin(u * 2.9 + sd * 5.0);
  let s = abs(sin(w * 3.14159));
  let id = floor(w);
  let k = 0.45 + 0.55 * fract(sin(id * 12.9898 + sd * 78.233) * 437.5453);
  return pow(s, 0.6) * k;
}
//
fn goods_dent(x: f32) -> f32 { let t = lsat(1.0 - x); return t * (2.0 - t); }

fn goods_broad(q: LQ) -> LR {
  var o = lr0();
  let i = u32(q.g0.x); let sd = q.g0.y; let g = q.g0.z;
  let A = goods_v4(i); let B = goods_v4(i + 4u); let C = goods_v4(i + 8u); let E = goods_v4(i + 12u);
  var off = vec3f(0.0); var lit = 1.0; var cav = 1.0; var keep = 0.4;
  let open = mix(0.6, 1.0, lss(0.2, 0.8, q.ao));
  if (q.kind == 128u) {
    //
    let r = q.p - A.xyz; let W = A.w; let H = B.w; let D = C.w;
    let u = dot(r, B.xyz);
    let lying = E.z;
    let dn = (E.x - q.p.y) + (dot(r, vec3f(-B.z, 0.0, B.x)) + H * 0.5) * lying;
    let t = lsat(dn / H);
    let n = select(clamp(round(W / 0.16), 2.0, 4.0), q.g1.w, q.g1.w > 0.0);
    let x = u / W;
    //
    let lean = (sd - 0.5) * 0.9;
    let fu = (x * (1.2 - 0.3 * t) + lean * t * 0.2 + 0.02 * sin(t * 3.0 + sd * 9.0)) * n + sd * 7.0;
    let f = goods_folds(fu, sd);
    //
    let sagc = 0.32 + 0.25 * sd + 0.5 * (x + 0.2 * (sd - 0.5)) * (x + 0.2 * (sd - 0.5)) * 2.0 - 0.1;
    let ds = (t - sagc) / 0.12;
    let sag = goods_bell(ds) * lss(0.3, 0.5, W) * lss(0.1, 0.5, sin(x * 3.0 + sd * 11.0) * 0.5 + 0.5);
    let cut = step(E.w, -0.5);
    let grow = mix(lss(0.03 + q.g1.z, 0.5 + q.g1.z * 0.6, t), 0.8, lying) * (1.0 - cut * lss(0.8, 1.0, t));
    let v = (f - E.y) * grow;
    off = C.xyz * (v * D + sag * D * 0.25 * grow);
    //
    let hem = lss(0.55, 1.0, t) * (1.0 - lying) * (1.0 - cut) * q.g1.x;
    off.y += hem * (f * 0.8 + 0.6 * sin(x * 3.3 + sd * 20.0) + 0.6) * min(D, H * 0.08);
    off += B.xyz * ((x * (0.6 - f) * 1.2 + 0.4 * sin(t * 2.5 + sd * 8.0)) * max(E.w, 0.2)) * D * grow * (1.0 - lying);
    let fv = f;
    let valley = 1.0 - lss(0.1, 0.5, fv);
    let crest = lss(0.4, 0.9, fv);
    lit = 1.05 + grow * q.g1.y * (0.4 * crest - 0.7 * valley - 0.2 * sag);
    cav = 1.0 - 0.5 * valley * grow;
    keep = 0.35;
  } else if (q.kind == 129u) {
    //
    let d = q.p.xz - A.xz; let H = B.x; let D = B.y;
    let e = d / B.zw; let er = length(e);
    let rd = normalize(vec3f(e.x / B.z, 0.0, e.y / B.w) + vec3f(1e-5, 0.0, 0.0));
    let t = lsat((q.p.y - A.y) / H);
    let a = atan2(e.y, e.x);
    let hold = lss(0.0, 0.2, t) * mix(1.0 - lss(0.75, 1.0, t), 1.0 - 0.5 * lss(0.8, 1.0, t), C.w);
    let wall = lss(0.2, 0.9, er);
    //
    let da = a - C.y;
    let belly = goods_bell((t - 0.3) / 0.3) * (0.6 + 0.4 * cos(da + 1.0));
    let cave = goods_dent(length(vec2f((fract(da / goods_TAU + 0.5) - 0.5) * 3.0, (t - 0.65) / 0.35)));
    let db = a - C.x - 0.9;
    let cave2 = goods_dent(length(vec2f((fract(db / goods_TAU + 0.5) - 0.5) * 3.5, (t - 0.45) / 0.3)));
    //
    let cu = t * 2.2 + 0.7 * sin(a + C.z) + 0.25 * sin(a * 2.0 + sd * 9.0);
    let cf = abs(fract(cu) - 0.5) * 2.0;
    let cm = lss(-0.2, 0.6, sin(a * 1.0 + floor(cu) * 2.4 + sd * 7.0));
    let crease = (1.0 - lss(0.0, 0.6, cf)) * cm;
    let v = (belly * 0.7 - cave * 1.3 - cave2 * 1.0 - crease * 0.6) * hold * wall;
    off = rd * v * D;
    //
    let sl = vec3f(cos(C.y), 0.0, sin(C.y));
    off += sl * (t * t) * D * 1.0 * C.w;
    off.y -= (t * t) * D * (0.5 + 0.6 * dot(e, sl.xz)) * C.w;
    var low = lsat((cave * 0.8 + cave2 * 0.7 + crease * 0.7) * hold * wall);
    lit = 1.12 + 0.35 * belly * hold * wall - 0.6 * low;
    if (E.x > 0.5) { //
      let up = lss(0.1, 0.8, t);
      let pit = goods_dent(length((e - vec2f(0.25 * E.y, 0.1)) / vec2f(0.6, 0.7)));
      let cu2 = e.x * 1.3 + e.y * 0.8 * E.y + 0.3 * sin(e.y * 3.0 + sd * 8.0) + sd * 3.0;
      let cr2 = (1.0 - lss(0.0, 0.4, abs(fract(cu2) - 0.5) * 2.0)) * lss(-0.6, 0.4, sin(e.y * 2.5 + floor(cu2) * 2.0 + sd * 5.0));
      let hump = goods_bell(length(e - vec2f(-0.45 * E.y, -0.2)) / 0.6);
      let w2 = (-pit * 1.2 - cr2 * 0.8 + hump * 0.6 * C.w) * up;
      off = rd * (belly * 0.5 - cave2 * 0.8) * hold * wall * D + vec3f(0.0, w2 * D, 0.0);
      low = lsat((pit * 0.8 + cr2) * up + cave2 * 0.6 * hold * wall);
      lit = 1.15 + 0.35 * hump * up - 0.7 * low;
    }
    cav = 1.0 - 0.5 * low;
    keep = 0.5;
  } else if (q.kind == 131u) { //
    let r = q.p - A.xyz; let u = vec2f(dot(r, B.xyz), dot(r, C.xyz)) / A.w; let rr = length(u);
    let d1 = goods_dent(length((u - vec2f(0.75, -0.35)) / vec2f(0.6, 0.5)));
    let d2 = goods_dent(length((u - vec2f(-0.6, 0.1)) / vec2f(0.45, 0.55)));
    let d3 = goods_dent(length((u - vec2f(-0.1, -0.45)) / vec2f(0.4, 0.35)));
    let hold = 1.0 - lss(0.45, 0.85, u.y);
    let k = max(d1, max(d2 * 0.8, d3 * 0.6)) * hold;
    let rd = (B.xyz * u.x + C.xyz * u.y) / max(rr, 1e-3);
    let rim = lss(0.5, 1.0, rr);
    off = (E.xyz * (k * 0.8 - d3 * hold * 0.9) - rd * max(d1, d2) * hold * rim * 0.9) * B.w;
    lit = 1.05 + (0.3 * d1 - 0.45 * d2 - 0.35 * d3) * hold;
    keep = 0.6;
  } else {
    //
    let d = q.p.xz - A.xz; let H = B.x; let D = B.y; let R = A.w;
    let r = max(length(d), 1e-5); let rd = vec3f(d.x / r, 0.0, d.y / r);
    let t = lsat((q.p.y - A.y) / H); let a = atan2(d.y, d.x);
    var k = 0.0; var lip = 0.0;
    for (var j = 0u; j < 3u; j++) {
      let Q = goods_v4(i + 12u + j * 4u);
      let ex = (fract((a - Q.x) / goods_TAU + 0.5) - 0.5) * goods_TAU * R / Q.z;
      let ey = (t - Q.y) * H / Q.w;
      let x = length(vec2f(ex + ey * 0.3, ey)) * (1.0 + 0.12 * sin(ex * 3.0 + ey * 2.0 + sd * 9.0));
      k = max(k, goods_dent(x) * select(1.0, 0.6, j == 2u));
      lip = max(lip, goods_bell((x - 1.05) / 0.3));
    }
    let Q = goods_v4(i + 24u);
    let rx = abs(fract((a - Q.x) / goods_TAU + 0.5) - 0.5) * goods_TAU / Q.y;
    let bend = lsat(1.0 - rx * rx);
    let top = lss(0.45, 1.0, t);
    let wm = lss(B.z, B.z + 0.35, r / R) * lss(0.0, 0.15, t) * mix(1.0, 1.0 - lss(0.85, 1.0, t), C.x);
    let v = (-k - bend * top * 0.9 * (1.0 - C.x) + lip * 0.12) * wm;
    off = rd * v * D;
    off.y = -bend * bend * top * Q.z * wm;
    let outer = lss(-0.2, 0.4, dot(q.sn, rd));
    lit = 1.15 + outer * wm * (0.7 * lip - 0.55 * k);
    cav = 1.0 - 0.35 * k * outer * wm;
    keep = 0.6;
  }
  o.off = off * g;
  if (q.g0.w > 0.5) { return o; }
  o.lit = clamp(mix(1.0, lit, open * min(g, 1.0)), 0.25, 2.2);
  o.cav = cav; o.keep = keep;
  return o;
}

fn goods_relief(q: LQ) -> LR {
  if (q.kind >= 128u) { return goods_broad(q); }
  var o = lr0();
  let kind = q.kind & 31u; let rider = (q.kind & 32u) != 0u || (kind == 14u && q.mat != 34u);
  let rc = u32(q.g1.x); let fr = q.g1.y; let sd = q.g1.z; let g = q.g1.w;
  //
  let A = goods_v4(rc); let Wt = goods_v4(rc + 4u); let C = goods_v4(rc + 8u); let E = goods_v4(rc + 12u);
  let frame = u32(A.x);

  var fm = vec4f(0.0); var bite = 0.0;
  if (fr >= 0.0) { let f = goods_form(u32(fr), q.p); fm = f[0]; bite = f[1].x; }
  o.off = fm.xyz;
  if (rider && frame == 0u) { return o; }

  //
  var uv = vec2f(0.0); var tile = A.yz; var rd = q.n; var t = 0.0; var ang = 0.0; var rr = 0.0; var R = 1.0;
  var H = 1.0; var side = 1.0;
  var ext = vec2f(1.0);
  if (frame == 0u) { //
    let c = goods_v4(u32(q.g0.x)); let m = goods_v4(u32(q.g0.x) + 4u);
    let d = q.p.xz - c.xz; rr = max(length(d), 1e-5); rd = vec3f(d.x / rr, 0.0, d.y / rr); R = c.w; H = m.x;
    ang = atan2(d.y, d.x) / goods_TAU + 0.5; let y = q.p.y - c.y; t = y / H; side = dot(q.n, rd);
    let circ = goods_TAU * R; tile.x = circ / max(1.0, round(circ / tile.x));
    uv = vec2f(ang * circ, y);
  } else if (frame == 1u) { //
    let an = abs(q.n);
    uv = select(vec2f(q.p.x * 0.8 + q.p.z * 0.6, q.p.y), q.p.xz, an.y > 0.7);
    t = (q.p.y - q.g0.x) / max(q.g0.y, 0.01); H = q.g0.y;
  } else if (frame == 2u) { //
    let s = select(q.uv, q.uv.yx, (q.kind & 64u) != 0u);
    let L = abs(q.g0.z);
    t = (s.x - q.g0.x) * select(1.0, -1.0, q.g0.z < 0.0) / L; ang = (s.y - q.g0.y) / q.g0.w;
    uv = vec2f(ang * q.g0.w, t * L); H = L; ext = vec2f(q.g0.w, L);
    tile.x = q.g0.w / max(1.0, round(q.g0.w / tile.x));
  } else if (frame == 3u) { //
    let i = u32(q.g0.x); let O = goods_v4(i); let U = goods_v4(i + 4u); let V = goods_v4(i + 8u);
    let N = goods_v4(i + 12u);
    ext = vec2f(U.w, V.w); rd = N.xyz;
    if (O.w > 0.5) { let d = q.p.xz - O.xz; rr = max(length(d), 1e-5); rd = vec3f(d.x / rr, 0.0, d.y / rr);
      let a = atan2(d.y, d.x) - U.x; let am = a - goods_TAU * floor((a - U.y * 0.5) / goods_TAU + 0.5);
      uv = vec2f(am * U.z, q.p.y - O.y);
    }
    else { let d = q.p - O.xyz; uv = vec2f(dot(d, U.xyz), dot(d, V.xyz)); }
  } else if (frame == 4u) { //
    let d = q.p - q.g0.xyz; let n = normalize(d + 1e-6); R = q.g0.w;
    ang = atan2(n.z, n.x) / goods_TAU + 0.5; t = n.y; rd = n;
    let circ = goods_TAU * R; tile.x = circ / max(1.0, round(circ / tile.x)); uv = vec2f(ang * circ, n.y * R);
  } else { //
    let i = u32(q.g0.x); let Q = goods_v4(i); let N = goods_v4(i + 4u); let K = goods_v4(i + 8u);
    let Z = goods_v4(i + 12u);
    rd = N.xyz; ext = Q.zw; H = K.w; side = dot(q.sn, rd);
    let r = q.p - K.xyz;
    uv = vec2f(dot(r, Z.xyz), (K.y + H * 0.5 - q.p.y) + dot(r, vec3f(-Z.z, 0.0, Z.x)) * Z.w);
    t = (K.y + H * 0.5 - q.p.y) / H;
    ang = N.w; //
  }

  let lod = clamp(log2(max(q.sp / min(tile.x, tile.y) * 1024.0, 1.0)) - 1.0, 0.0, 8.0);
  let st = uv / tile + vec2f(sd * 7.31, sd * 3.17);
  let F = goods_tex(u32(A.w), st, lod);
  var h = dot(F, Wt) + C.x;
  var low = lsat(-h / max(E.y, 1e-5));
  var high = lsat(h / max(E.y, 1e-5));
  var off = vec3f(0.0); var cav = 0.0; var alb = 0.0; var ro = 0.0;

  switch kind {
    case 0u, 2u, 29u: { //
      let outer = lss(0.0, 0.5, side); let wall = lss(0.6, 0.85, rr / R);
      let top = (1.0 - t) * H; let heat = q.g0.y;
      let kn = lsat(-fm.w);
      let crust = lss(0.0, 0.1, F.g - (0.8 - 0.6 * heat * (1.0 - lss(0.05, 0.2 + 0.35 * heat, t)))) * outer * step(0.25, heat);
      let bead = goods_bell((top - 0.005) / 0.006) * select(1.0, 0.0, kind == 29u);
      let th = 0.8 - 0.55 * max(kn, 1.0 - lss(0.0, 0.02, min(top, t * H)));
      let chip = lss(th, th + 0.1, F.b) * q.g0.z * outer;
      h = (crust * (0.0008 + 0.002 * F.g) + bead * 0.001 - chip * 0.0006) * wall;
      low = max(kn * outer, chip * 0.6); high = 0.0;
      cav = crust * (1.0 - F.g) * 0.6; alb = -0.3 * crust - 0.5 * chip + 0.1 * heat * (1.0 - lss(0.0, 0.4, t));
      ro = 0.3 * crust + 0.3 * chip;
    }
    case 1u: { //
      let d = q.p.xz - q.g0.xy; let tr = length(d) / q.g0.z;
      off.y = h + sin(atan2(d.y, d.x) * 2.0 + sd * 6.0) * 0.018 * q.g0.z * tr * tr; h = 0.0;
    }
    case 3u: { //
      let heat = q.g0.z * (1.0 - lss(0.1, 0.5, abs(q.p.x + 1.04)));
      let crust = lss(0.0, 0.1, F.g - (0.8 - 0.6 * heat * (1.0 - lss(0.1, 0.6, t)))) * step(0.2, heat);
      let chip = lss(0.6, 0.7, F.b) * q.g0.w;
      h = (F.r - 0.5) * 0.014 + F.a * 0.0008 + crust * (0.001 + 0.002 * F.g) - chip * 0.0006;
      low = lsat((0.5 - F.r) * 2.5); cav = crust * (1.0 - F.g) * 0.8; alb = -0.4 * crust - 0.15 * F.a - 0.5 * chip;
      ro = 0.3 * crust - 0.12 * F.a + 0.3 * chip;
    }
    case 4u: { //
      let s2 = (1.0 - lss(0.7, 0.95, abs(q.n.y))) * lss(0.0, 0.012, q.g0.x + q.g0.y - q.p.y);
      h *= s2; low *= s2; high = 0.0;
    }
    case 8u: { //
      let n = max(14.0, round(goods_TAU * R / max(0.0055, R * 0.2)));
      let rib = lss(0.2, 0.8, 0.5 - 0.5 * cos(ang * n * goods_TAU));
      let w = lss(0.6, 1.4, goods_TAU * R / n / q.sp) * lss(0.1, 0.22, t) * (1.0 - lss(0.75, 0.9, t)) * lss(0.7, 0.85, rr / R);
      let ring = goods_bell((rr / R - 0.7) / 0.12) * lss(0.6, 0.9, q.n.y);
      off = rd * (-(1.0 - rib) * clamp(R * 0.06, 0.0009, 0.0018) * w);
      h = -ring * 0.0007; low = max((1.0 - rib) * w, ring * 0.6); high = rib * w * 0.6;
    }
    case 9u, 10u: { //
      let outer = lss(-0.1, 0.4, side + 0.3 * max(-q.n.y, 0.0));
      let pitch = E.z * clamp(R / 0.09, 0.7, 1.3); let s0 = (t * H + rr * 0.4) / pitch;
      let s = s0 + 0.5 * sin(s0 * 0.9 + sd * 9.0) + 0.12 * sin(ang * goods_TAU + sd * 6.0);
      let w = lss(0.5, 1.5, pitch / q.sp) * lss(0.05, 0.2, t) * (1.0 - lss(0.85, 0.97, t)) * mix(0.4, 1.0, outer);
      let ring = sin(s * goods_TAU) * (0.35 + 0.65 * (0.5 + 0.5 * sin(s0 * 1.7 + sd * 20.0))) * (0.6 + 0.8 * F.r);
      h = ring * E.w * w;
      low = lsat(-ring) * w; high = lsat(ring) * w;
      alb = bite * 0.5; ro = bite * 0.45; //
    }
    case 11u: { //
      let n = max(10.0, round(goods_TAU * R / 0.018));
      let fl = 0.5 - 0.5 * cos(ang * n * goods_TAU);
      let z = max(lss(0.012, 0.02, t * H) * (1.0 - lss(0.1, 0.15, t)), lss(q.g0.y, q.g0.y + 0.05, t) * (1.0 - lss(q.g0.y + 0.15, q.g0.y + 0.22, t))) * lss(0.4, 0.8, side);
      h = (fl - 0.8) * 0.001 * z; low = (1.0 - fl) * z; high = 0.0;
    }
    case 12u: { //
      low = lsat(-fm.w) * lss(0.4, 0.7, rr / R);
    }
    case 14u, 15u: { //
      let x = clamp(uv.x, 0.0, ext.x); let y = clamp(uv.y, 0.0, ext.y);
      let full = q.g0.w > 1.5;
      var cx = abs(x - q.g0.y * ext.x); if (full) { cx = min(cx, ext.x - cx); }
      let cy = select(y, ext.y - y, fract(q.g0.w * 0.5) > 0.25);
      let e = min(select(min(x, ext.x - x), 1.0, full), min(y, ext.y - y));
      let size = min(min(ext.x, ext.y) * E.z, E.w);
      let cd = (cx + cy * 1.1) / size; let lift = lsat(1.0 - cd) * q.g0.z;
      let el = (1.0 - lss(0.0, 0.014, e)) * lss(0.45, 0.7, F.r);
      let inside = step(-0.004, min(min(uv.x, ext.x - uv.x), min(uv.y, ext.y - uv.y)));
      off = rd * (lift * lift * size * 0.25 + el * el * 0.0025 * f32(kind == 14u) + h) * select(1.0, inside, rider);
      h = 0.0; low = max(low, goods_bell((cd - 1.02) * 3.5) * q.g0.z); high = max(high, lift);
    }
    case 17u: { //
      let end = max(min(t, 1.0 - t) * H, 0.0); let k = q.g0.w / 0.069;
      let tz = 0.014 * k; let neck = 1.0 - lss(tz, tz + 0.02 * k, end);
      let gather = 1.0 - lss(0.012, 0.045 * k, end);
      let pl = 0.5 + 0.5 * cos((ang * 8.0 + F.r) * goods_TAU);
      let td = (end - tz) / (0.004 * k); let tie = 1.0 - lss(0.4, 1.0, abs(td));
      h = mix(h, (pl - 0.5) * 0.0026, gather) - neck * neck * 0.005 * (0.4 + 0.6 * lss(0.0, tz, end));
      h = mix(h, -0.003 + 0.0005 * cos((td * 1.5 + ang) * goods_TAU), tie) * k;
      let mid = sin(lsat(t) * 3.14159);
      off = vec3f(cos(sd * 40.0), 0.0, sin(sd * 40.0)) * mid * mid * H * 0.05;
      low = mix(low, 1.0 - pl, gather) * (1.0 - tie); alb = tie * 0.4; ro = tie * 0.3;
    }
    case 18u, 30u: { //
      let tt = lsat(select(t, 1.0 - t, kind == 30u)); let dir = vec3f(cos(sd * 40.0), 0.0, sin(sd * 40.0));
      off = (dir * tt * tt * E.z + vec3f(-dir.z, 0.0, dir.x) * sin(tt * 5.0 + sd * 9.0) * tt * 0.025) * H;
      h *= (1.0 - 0.6 * lss(0.4, 1.0, tt) * f32(kind == 18u)) * lss(0.0, 0.08, tt) * select(clamp(q.g0.w / 0.056, 0.5, 1.5), q.g0.z, kind == 30u);
    }
    case 19u: { //
      let pole = 1.0 - lss(0.55, 0.95, abs(t));
      let lobe = sqrt(abs(sin((ang * E.z + F.r * 0.9) * 3.14159))) * (0.6 + 0.8 * F.r);
      let flap = lss(0.55, 0.62, F.r);
      h = ((lobe - 0.75) * E.w + h + flap * 0.0012) * pole * clamp(R / 0.035, 0.6, 1.4);
      low = max(low, (1.0 - lss(0.1, 0.6, lobe)) * 0.7) * pole; high = flap * pole;
    }
    case 20u: { off.y = h; h = 0.0; } //
    case 24u, 25u: { //
      let pitch = clamp(q.g0.y / 5.0, 0.045, 0.085);
      let u = uv.x / pitch + (F.r - 0.5) * 1.2 + 0.4 * sin(uv.x * 23.0 + sd * 9.0) + uv.y * (sd - 0.5) * 4.0;
      let s = sin(u * goods_TAU);
      let grow = mix(lss(0.0, 0.25, t), 1.0, step(0.5, q.g0.z));
      let v = (s * (0.45 + 0.7 * F.r) * (0.8 + 0.3 * sin(uv.x * 41.0 + sd * 20.0)) + (F.g - 0.25) * 0.6) * grow;
      off = rd * (v + ang * grow) * pitch * mix(0.15, 0.1, step(0.5, q.g0.z));
      let fv = v * select(1.0, clamp(side * 4.0, -1.0, 1.0), q.g0.w > 0.5);
      let Q = goods_v4(u32(q.g0.x)); let cu = q.uv - Q.xy;
      let e = max(min(min(cu.x, Q.z - cu.x), min(cu.y, Q.w - cu.y)), 0.0);
      let hem = 1.0 - lss(0.018, 0.022, e); let groove = goods_bell((e - 0.02) / max(0.003, q.sp * 1.5));
      h = hem * 0.0015 + goods_bell((e - 0.005) / 0.007) * 0.0015 - groove * 0.001 + (F.a - 0.3) * E.z * (1.0 - hem);
      low = max(lsat(-fv * 1.3), max(groove * 0.8, (1.0 - F.a) * E.w * (1.0 - hem))); high = lsat(fv);
    }
    case 27u: { //
      let lay = max(ext.x * 1.6, 0.014);
      let ph = fract(ang * 3.0 + t * H / lay * 3.0);
      let strand = sqrt(max(sin(ph * 3.14159), 0.0));
      let w = lss(0.6, 1.5, lay / 3.0 / q.sp);
      h = (strand - 0.65) * min(ext.x / goods_TAU, 0.008) * 0.5 * w + h;
      low = (1.0 - strand) * w; high = strand * w * 0.5;
    }
    default: {}
  }
  o.off += off * g;
  if (rider) { return o; }
  o.h = h * g;
  o.cav = 1.0 - lsat(low * C.y + cav);
  o.alb = 1.0 + C.y * 0.2 + (high - low) * C.z + alb;
  o.rough = ro + low * C.w;
  o.keep = E.x;
  return o;
}
`,
};
