// AkıllıPark ortak veri katmanı: site (index.html) ve yönetim paneli (admin.html) aynı localStorage verisini kullanır.
const AP_KEY = 'akillipark.yerler.v1';

// İlk açılışta oluşturulan örnek veri (20 park yeri)
function apTohum() {
  const a = [];
  for (let i = 1; i <= 20; i++) {
    a.push({
      id: i,                                   // benzersiz kimlik
      code: 'A-' + String(i).padStart(2, '0'), // yer kodu
      zone: 'A Blok',                          // bölge
      type: (i === 1 || i === 11) ? 'Engelli' : (i === 10 || i === 20) ? 'Elektrikli' : 'Normal',
      fee: 20,                                 // saatlik ücret (₺)
      note: '',
      st: 'free',                              // free | wait | busy
      plate: '', until: 0, since: 0,
      created: Date.now() - (21 - i) * 60000
    });
  }
  const plakalar = ['34KL4821', '06AB123', '35DE7710', '16TR905', '41FG332', '07YU2204', '01MN556', '34ZZ1907'];
  const yerler = [1, 3, 4, 8, 11, 13, 16, 18];
  plakalar.forEach((p, k) => {
    const s = a[yerler[k]];
    s.st = 'busy'; s.plate = p; s.since = Date.now() - (k + 1) * 7 * 60000;
  });
  return a;
}

function apYukle() {
  try {
    const d = JSON.parse(localStorage.getItem(AP_KEY));
    if (Array.isArray(d)) return d;           // boş liste de geçerli (tüm kayıtlar silinmiş olabilir)
  } catch (e) {}
  const t = apTohum();
  apKaydet(t);
  return t;
}
function apKaydet(a) { try { localStorage.setItem(AP_KEY, JSON.stringify(a)); } catch (e) {} }
function apSifirla() { const t = apTohum(); apKaydet(t); return t; }
