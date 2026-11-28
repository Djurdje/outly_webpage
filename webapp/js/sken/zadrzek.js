/* Zadrzek skenerja (issue Djurdje/outly-backend#444, A2): kamera vidi isto kodo vec okvirjev (in sekund) zapored, zato koda, ki je
   ze dobila odlocitev, se spregleda, dokler jo kamera vidi, in se 3 s po zadnjem pojavu (vsak pojav v kadru podaljsa zadrzek).
   Pomni se zadnjih ~10 odlocenih kod: gost A, ki se za gostom B vrne v kader, ne dobi rdecega "ze skenirano".
   Koda, ki je 3 s ni bilo v kadru, je normalen nov sken. Cista datoteka brez uvozov (preizkusi jo tudi node); odlocanje o vstopnici
   (motor.js sken) se tu NE dotika. Kode ostanejo samo v pomnilniku strani (nikoli v shrambi). */

export const ZADRZEK_MS = 3000;       // drseci zadrzek po zadnjem pojavu odlocene kode
export const NAJVEC_KOD = 10;         // koliko zadnjih odlocenih kod se pomni
export const ZADRZEK_BREZ_ODLOCITVE_MS = 2000;   // rumeno / napaka (ni odlocitve): kratek, nedrseci - vratar lahko kmalu poskusi znova

export function ustvariZadrzek({ ms = ZADRZEK_MS, najvec = NAJVEC_KOD } = {}) {
  const kode = new Map();   // koda -> { zadnji (ms), ms, drsece }; vrstni red vstavljanja = od najstarejse odlocene

  return {
    /** Ali je ta pojav kode treba spregledati? Spregledan pojav podaljsa drseci zadrzek; po izteku koda ni vec zadrzana. */
    spregledana(koda, zdaj) {
      const z = kode.get(koda);
      if (!z) return false;
      if (zdaj - z.zadnji < z.ms) { if (z.drsece) z.zadnji = zdaj; return true; }
      kode.delete(koda);
      return false;
    },
    /** Koda je dobila odlocitev (zelena/rdeca) ali ne (rumena/napaka: odlocitev je false). */
    odlocena(koda, zdaj, odlocitev = true) {
      kode.delete(koda);   // najnovejsa gre na konec
      kode.set(koda, { zadnji: zdaj, ms: odlocitev ? ms : ZADRZEK_BREZ_ODLOCITVE_MS, drsece: !!odlocitev });
      while (kode.size > najvec) kode.delete(kode.keys().next().value);
    },
    pozabi() { kode.clear(); },
    get velikost() { return kode.size; }
  };
}
