/**
 * Öğrenci Takip Paneli - sunucu tarafı (Google Apps Script)
 *
 * GÜVENLİK KURALI: Sonu "_" ile bitmeyen her fonksiyon tarayıcıdan çağrılabilir.
 * Bu yüzden dışarıya yalnızca doGet, doPost, api, onEdit, kurulum ve ogretmenSifresiSifirla açıktır;
 * son ikisi sadece betiğin sahibi tarafından çalıştırılabilir.
 */

var DILIM = 'Europe/Istanbul';
var OTURUM_GUN = { ogretmen: 1, ogrenci: 30 };
var OZET_TUR = 200;
var EN_FAZLA_HATALI = 5;

var TABLOLAR = {
  Kullanicilar: ['id', 'kullaniciAdi', 'sifreOzet', 'tuz', 'sifreSurum', 'rol', 'grup', 'etiket', 'aktif', 'sifreDegismeli', 'olusturma'],
  Profiller: ['id', 'adSoyad', 'baslangicTarihi', 'okul', 'sinif', 'hedef', 'guncelleme'],
  Notlar: ['id', 'ogrenciId', 'tarih', 'metin', 'olusturma'],
  Hedefler: ['id', 'ogrenciId', 'tur', 'baslik', 'aciklama', 'miktar', 'birim', 'baslangic', 'bitis', 'tamamZamani', 'olusturma'],
  Ilerlemeler: ['id', 'hedefId', 'ogrenciId', 'tarih', 'miktar', 'aciklama', 'kayitZamani'],
  Randevular: ['id', 'ogrenciId', 'zaman', 'konu', 'durum', 'olusturma'],
  CalismaSonuclari: ['id','ogrenciId','ders','konu','toplam','dogru','yanlis','guncelleme'],
  DenemeSonuclari: ['id','ogrenciId','tarih','tur','ad','ders','toplam','dogru','yanlis','silindi','guncelleme'],
  KonuTakibi: ['id','ogrenciId','ders','konu','durum','silindi','guncelleme'],
  PlanSablonlari: ['id','ad','satirlar','silindi','olusturma'],
  ProgramDonemleri: ['id','ogrenciId','bas','okulRengi','eski'],
  Program: ['id', 'ogrenciId', 'tarih', 'ders', 'sureDk', 'konu', 'aciklama', 'tamamZamani', 'olusturma']
};

/* ------------------------------------------------------------------ */
/* Dışarıya açık fonksiyonlar                                          */
/* ------------------------------------------------------------------ */

function doGet() {
  return ContentService.createTextOutput('Öğrenci Takip Paneli sunucusu çalışıyor.');
}

/** GitHub Pages'teki ekranların istekleri buraya gelir. */
function doPost(e) {
  var istek;
  try { istek = JSON.parse(e.postData.contents); } catch (hata) { istek = null; }
  return ContentService.createTextOutput(JSON.stringify(api(istek))).setMimeType(ContentService.MimeType.JSON);
}

/** Apps Script düzenleyicisinden bir kez çalıştırılır. */
function kurulum() {
  sahipMi_();
  var ozellik = PropertiesService.getScriptProperties();
  if (!ozellik.getProperty('GIZLI_ANAHTAR')) {
    ozellik.setProperty('GIZLI_ANAHTAR', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
  }
  var defter;
  if (ozellik.getProperty('TABLO_ID')) {
    defter = SpreadsheetApp.openById(ozellik.getProperty('TABLO_ID'));
  } else {
    defter = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create('Öğrenci Takip Paneli - Veriler');
    ozellik.setProperty('TABLO_ID', defter.getId());
  }
  Object.keys(TABLOLAR).forEach(function (ad) {
    var sayfa = defter.getSheetByName(ad) || defter.insertSheet(ad);
    if (sayfa.getLastRow() === 0) {
      sayfa.getRange(1, 1, 1, TABLOLAR[ad].length).setNumberFormat('@').setValues([TABLOLAR[ad]]);
      sayfa.setFrozenRows(1);
    }
  });
  BELLEK_ = {};
  if (tablo_('Kullanicilar').some(function (k) { return k.rol === 'ogretmen'; })) {
    console.log('Kurulum zaten yapılmış. Öğretmen şifresini unuttuysanız ogretmenSifresiSifirla fonksiyonunu çalıştırın.');
    return;
  }
  var sifre = geciciSifre_();
  kullaniciOlustur_('ogretmen', sifre, 'ogretmen', '', 'Öğretmen');
  console.log('Kurulum tamam. Kullanıcı adı: ogretmen   Geçici şifre: ' + sifre + '   (İlk girişte değiştirmeniz istenecek.)');
}

/** Öğretmen şifresi unutulursa düzenleyiciden çalıştırılır. */
function ogretmenSifresiSifirla() {
  sahipMi_();
  var k = tablo_('Kullanicilar').filter(function (x) { return x.rol === 'ogretmen'; })[0];
  if (!k) throw new Error('Önce kurulum fonksiyonunu çalıştırın.');
  var sifre = geciciSifre_();
  sifreYaz_(k, sifre, true);
  console.log('Kullanıcı adı: ' + k.kullaniciAdi + '   Yeni geçici şifre: ' + sifre);
}

/** Bütün isteklerin geçtiği tek kapı. Yetki kontrolü burada yapılır. */
function api(istek) {
  var kilit = null;
  try {
    BELLEK_ = {};
    istek = istek || {};
    var eylem = Object.prototype.hasOwnProperty.call(EYLEMLER_, istek.eylem) ? EYLEMLER_[istek.eylem] : null;
    if (!eylem) throw hata_('Bilinmeyen işlem.');
    if (eylem.yaz) {
      kilit = LockService.getScriptLock();
      if (!kilit.tryLock(20000)) { kilit = null; throw hata_('Sistem şu an yoğun, lütfen tekrar deneyin.'); }
    }
    var ben = null;
    if (eylem.rol !== 'herkes') {
      ben = oturumKullanicisi_(istek.token);
      if (!ben) throw hata_('Oturumunuz sona erdi, lütfen yeniden giriş yapın.', 'OTURUM');
      if (eylem.rol !== 'girisli' && ben.rol !== eylem.rol) throw hata_('Bu işlem için yetkiniz yok.', 'YETKI');
      if (ben.sifreDegismeli === '1' && !eylem.sifresizOlur) throw hata_('Önce şifrenizi değiştirmelisiniz.', 'SIFRE');
    }
    var sonuc = eylem.calistir(istek.veri || {}, ben);
    if (kilit) {
      SpreadsheetApp.flush();
      onbellegeYaz_(true);
      kilit.releaseLock();
      kilit = null;
    }
    // Ekranın yeni hali aynı yanıtta döner; tarayıcı ikinci bir istek yapıp beklemez.
    var gorunum = gorunum_(istek.gorunum, ben || BELLEK_.giren);
    onbellegeYaz_(false);
    return { ok: true, veri: sonuc === undefined ? null : sonuc, gorunum: gorunum };
  } catch (e) {
    if (e && e.kullaniciya) return { ok: false, hata: e.message, kod: e.kod || '' };
    console.error(e && e.stack ? e.stack : e);
    return { ok: false, hata: 'Beklenmeyen bir hata oluştu, lütfen tekrar deneyin.', kod: 'SUNUCU' };
  } finally {
    if (kilit) kilit.releaseLock();
  }
}

/** İstenen ekranın verisini hazırlar. Yetki kuralları doğrudan istekle aynıdır. */
function gorunum_(g, k) {
  if (!g || !k || k.aktif !== '1' || k.sifreDegismeli === '1') return null;
  var ad = g.eylem === 'ilk' ? (k.rol === 'ogretmen' ? 'ogretmenOzet' : 'ogrenciPanel') : g.eylem;
  var e = Object.prototype.hasOwnProperty.call(EYLEMLER_, ad) ? EYLEMLER_[ad] : null;
  if (!e || e.yaz || e.rol !== k.rol) return null;
  try { return { eylem: ad, veri: e.calistir(g.veri || {}, k) }; } catch (x) { return null; }
}

/** Tabloda elle değişiklik yapılırsa bellekteki kopya bırakılır. */
function onEdit() {
  CacheService.getScriptCache().removeAll(Object.keys(TABLOLAR).map(onbellekAdi_));
}

/* ------------------------------------------------------------------ */
/* İşlemler                                                            */
/* ------------------------------------------------------------------ */

var EYLEMLER_ = {
  giris: { rol: 'herkes', calistir: giris_ },
  oturum: { rol: 'girisli', sifresizOlur: true, calistir: function (v, ben) { return kimlik_(ben); } },
  sifreDegistir: { rol: 'girisli', sifresizOlur: true, yaz: true, calistir: sifreDegistir_ },

  // Öğrenci: kimlik her zaman oturumdan alınır, tarayıcıdan gelen öğrenci numarası kullanılmaz.
  ogrenciPanel: { rol: 'ogrenci', calistir: function (v, ben) { return ogrenciPaneli_(ben, v.hafta); } },
  profilKaydet: { rol: 'ogrenci', yaz: true, calistir: function (v, ben) { profilYaz_(ben.id, v); } },
  ilerlemeEkle: { rol: 'ogrenci', yaz: true, calistir: ilerlemeEkle_ },
  ilerlemeSil: { rol: 'ogrenci', yaz: true, calistir: ilerlemeSil_ },
  hedefTamamla: { rol: 'ogrenci', yaz: true, calistir: hedefTamamla_ },
  programTikle: { rol: 'ogrenci', yaz: true, calistir: programTikle_ },

  sonucKaydet: { rol:'ogrenci', yaz:true, calistir:sonucKaydet_ },
  denemeKaydet: { rol:'girisli', yaz:true, calistir:denemeKaydet_ },
  denemeSil: { rol:'girisli', yaz:true, calistir:denemeSil_ },
  konuKaydet: { rol:'ogretmen', yaz:true, calistir:konuKaydet_ },
  konuSil: { rol:'ogretmen', yaz:true, calistir:konuSil_ },
  sablonKaydet: { rol:'ogretmen', yaz:true, calistir:sablonKaydet_ },
  sablonUygula: { rol:'ogretmen', yaz:true, calistir:sablonUygula_ },
  sablonSil: { rol:'ogretmen', yaz:true, calistir:function(v){guncelle_('PlanSablonlari',bul_('PlanSablonlari',v.id),{silindi:'1'});} },
  // Öğretmen
  ogretmenOzet: { rol: 'ogretmen', calistir: ogretmenOzeti_ },
  ogrenciDetay: { rol: 'ogretmen', calistir: function (v) { return ogrenciDetayi_(ogrenci_(v.id), v.hafta); } },
  ogrenciDetaylari: { rol: 'ogretmen', calistir: function () {
    return ogrenciler_().filter(function (k) { return k.aktif === '1'; }).map(function (k) { return ogrenciDetayi_(k); });
  } },
  ogrenciEkle: { rol: 'ogretmen', yaz: true, calistir: ogrenciEkle_ },
  ogrenciGuncelle: { rol: 'ogretmen', yaz: true, calistir: ogrenciGuncelle_ },
  ogrenciSil: { rol: 'ogretmen', yaz: true, calistir: ogrenciSil_ },
  ogrenciSifreSifirla: { rol: 'ogretmen', yaz: true, calistir: ogrenciSifreSifirla_ },
  notEkle: { rol: 'ogretmen', yaz: true, calistir: notEkle_ },
  notGuncelle: { rol: 'ogretmen', yaz: true, calistir: notGuncelle_ },
  notSil: { rol: 'ogretmen', yaz: true, calistir: function (v) { sil_('Notlar', bul_('Notlar', v.id)); } },
  hedefEkle: { rol: 'ogretmen', yaz: true, calistir: hedefEkle_ },
  hedefSureDegistir: { rol: 'ogretmen', yaz: true, calistir: hedefSureDegistir_ },
  hedefSil: { rol: 'ogretmen', yaz: true, calistir: hedefSil_ },
  randevuEkle: { rol: 'ogretmen', yaz: true, calistir: randevuEkle_ },
  randevuDurum: { rol: 'ogretmen', yaz: true, calistir: randevuDurum_ },
  haftaKaydet: { rol: 'ogretmen', yaz: true, calistir: haftaKaydet_ },
  gorevEkle: { rol: 'ogretmen', yaz: true, calistir: gorevEkle_ },
  gorevSil: { rol: 'ogretmen', yaz: true, calistir: gorevSil_ },
  programEkle: { rol: 'ogretmen', yaz: true, calistir: programEkle_ },
  programSil: { rol: 'ogretmen', yaz: true, calistir: function (v) { sil_('Program', bul_('Program', v.id)); } },
  programKopyala: { rol: 'ogretmen', yaz: true, calistir: programKopyala_ }
};

/* --- Oturum --- */

function giris_(v) {
  var ad = kullaniciAdiSadelestir_(v.kullaniciAdi);
  var onbellek = CacheService.getScriptCache();
  var anahtar = girisAnahtari_(ad);
  var hatali = Number(onbellek.get(anahtar) || 0);
  if (hatali >= EN_FAZLA_HATALI) throw hata_('Çok fazla hatalı deneme yapıldı. 15 dakika sonra tekrar deneyin.');
  var k = tablo_('Kullanicilar').filter(function (x) { return x.kullaniciAdi === ad; })[0];
  var sifre = String(v.sifre || '').slice(0, 200);
  if (!k || k.aktif !== '1' || !esitMi_(ozet_(sifre, k.tuz), k.sifreOzet)) {
    onbellek.put(anahtar, String(hatali + 1), 900);
    throw hata_('Kullanıcı adı veya şifre hatalı.');
  }
  onbellek.remove(anahtar);
  BELLEK_.giren = k;
  return { token: tokenUret_(k), ben: kimlik_(k) };
}

function girisAnahtari_(ad) {
  return 'giris_' + Utilities.base64EncodeWebSafe(ad.slice(0, 60), Utilities.Charset.UTF_8);
}

function sifreDegistir_(v, ben) {
  if (!esitMi_(ozet_(String(v.eski || '').slice(0, 200), ben.tuz), ben.sifreOzet)) throw hata_('Mevcut şifreniz hatalı.');
  var yeni = String(v.yeni || '');
  if (yeni.length < 8 || yeni.length > 100) throw hata_('Yeni şifre en az 8 karakter olmalı.');
  if (yeni === v.eski) throw hata_('Yeni şifre eskisinden farklı olmalı.');
  if (yeni !== v.tekrar) throw hata_('Yeni şifreler birbiriyle aynı değil.');
  sifreYaz_(ben, yeni, false);
  return { token: tokenUret_(ben), ben: kimlik_(ben) };
}

function kimlik_(k) {
  var p = k.rol === 'ogrenci' ? profil_(k.id) : null;
  return {
    rol: k.rol,
    ad: p && p.adSoyad ? p.adSoyad : k.kullaniciAdi,
    sifreDegismeli: k.sifreDegismeli === '1',
    profilEksik: k.rol === 'ogrenci' && !p
  };
}

function tokenUret_(k) {
  var bitis = Date.now() + (OTURUM_GUN[k.rol] || 1) * 86400000;
  var govde = k.id + '.' + bitis + '.' + k.sifreSurum;
  return govde + '.' + imza_('oturum|' + govde);
}

function oturumKullanicisi_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 4) return null;
  if (!esitMi_(imza_('oturum|' + p.slice(0, 3).join('.')), p[3])) return null;
  if (!(Number(p[1]) > Date.now())) return null;
  var k = tablo_('Kullanicilar').filter(function (x) { return x.id === p[0]; })[0];
  return k && k.aktif === '1' && k.sifreSurum === p[2] ? k : null;
}

/* --- Öğrenci --- */

/** Öğrencinin gördüğü her şey. Görüşme notları (Notlar) buraya bilerek hiç okunmaz. */
function ogrenciPaneli_(ben, hafta) {
  var simdi = simdi_().slice(0, 16);
  var ayrim = cizelgeAyir_(tablo_('Program').filter(function(p){return p.ogrenciId === ben.id;}));
  var donemler=programDonemleri_(ben.id,ayrim.program), bas=programVarsayilan_(donemler,bugun_()), aralik=programAraligi_(hafta||bas);
  return {
    programDonemleri:donemler, programVarsayilan:bas, programGrup:ben.grup,
    gelisimSurum: 1,
    denemeler: akademikKayitlar_('DenemeSonuclari', ben.id),
    konular: akademikKayitlar_('KonuTakibi', ben.id),
    bugun: bugun_(),
    programBas: aralik.bas,
    programBit: aralik.bit,
    profil: profil_(ben.id),
    hedefler: hedefler_(ben.id),
    program: ayrim.program.filter(function(p){return p.tarih >= aralik.bas && p.tarih <= aralik.bit;}).map(programDisa_),
    bugunProgram: ayrim.program.filter(function(p){return p.tarih === bugun_();}).map(programDisa_),
    gorevler: ayrim.gorevler.map(programDisa_),
    randevular: randevular_(ben.id).filter(function (r) { return r.durum === 'planlandi' && r.zaman >= simdi; })
  };
}

function profilYaz_(ogrenciId, v) {
  var yeni = {
    adSoyad: metin_(v.adSoyad, 80, 'İsim soyisim'),
    baslangicTarihi: tarih_(v.baslangicTarihi, 'Başlangıç tarihi'),
    okul: metin_(v.okul, 120, 'Okul'),
    sinif: sinif_(metin_(v.sinif, 20, 'Sınıf')),
    hedef: metin_(v.hedef, 300, 'Hedef'),
    guncelleme: simdi_()
  };
  var eski = tablo_('Profiller').filter(function (x) { return x.id === ogrenciId; })[0];
  if (eski) guncelle_('Profiller', eski, yeni);
  else { yeni.id = ogrenciId; ekle_('Profiller', yeni); }
}

function kendiHedefi_(id, ben) {
  var h = bul_('Hedefler', id);
  if (h.ogrenciId !== ben.id) throw hata_('Kayıt bulunamadı.');
  if (bugun_() > h.bitis) throw hata_('Bu hedefin süresi doldu. Değişiklik için öğretmeninize yazın.');
  return h;
}

function ilerlemeEkle_(v, ben) {
  var h = kendiHedefi_(v.hedefId, ben);
  var gun = tarih_(v.tarih, 'Tarih');
  if (gun > bugun_()) throw hata_('İleri bir tarih için kayıt girilemez.');
  if (gun < h.baslangic) throw hata_('Tarih, hedefin başlangıcından önce olamaz.');
  ekle_('Ilerlemeler', {
    id: Utilities.getUuid(), hedefId: h.id, ogrenciId: ben.id, tarih: gun,
    miktar: sayi_(v.miktar, 1, 100000, 'Miktar'), aciklama: metin_(v.aciklama, 300), kayitZamani: simdi_()
  });
  if (!h.tamamZamani && Number(h.miktar) > 0 && toplam_(h.id) >= Number(h.miktar)) guncelle_('Hedefler', h, { tamamZamani: simdi_() });
}

function ilerlemeSil_(v, ben) {
  var i = bul_('Ilerlemeler', v.id);
  if (i.ogrenciId !== ben.id) throw hata_('Kayıt bulunamadı.');
  var h = kendiHedefi_(i.hedefId, ben);
  sil_('Ilerlemeler', i);
  if (h.tamamZamani && Number(h.miktar) > 0 && toplam_(h.id) < Number(h.miktar)) guncelle_('Hedefler', h, { tamamZamani: '' });
}

function hedefTamamla_(v, ben) {
  var h = kendiHedefi_(v.id, ben);
  if (bugun_() < h.baslangic) throw hata_('Bu hedef henüz başlamadı.');
  guncelle_('Hedefler', h, { tamamZamani: v.tamam ? (h.tamamZamani || simdi_()) : '' });
}

function programTikle_(v, ben) {
  var p = bul_('Program', v.id);
  if (p.ogrenciId !== ben.id) throw hata_('Kayıt bulunamadı.');
  if (p.tarih > bugun_()) throw hata_('Bu görevin günü henüz gelmedi.');
  // Saat her zaman sunucudan alınır; öğrencinin cihaz saati kullanılmaz.
  guncelle_('Program', p, { tamamZamani: v.tamam ? (p.tamamZamani || simdi_()) : '' });
}

/* --- Öğretmen --- */

function ogretmenOzeti_() {
  var bugun = bugun_();
  var pazartesi = pazartesi_(bugun);
  var pazar = gunEkle_(pazartesi, 6);
  var profiller = {};
  tablo_('Profiller').forEach(function (p) { profiller[p.id] = p; });
  var hafta = {};
  var gunluk = [];
  cizelgeAyir_(tablo_('Program')).program.forEach(function (p) {
    if (p.tarih >= pazartesi && p.tarih <= pazar) {
      var h = hafta[p.ogrenciId] = hafta[p.ogrenciId] || { toplam: 0, biten: 0 };
      h.toplam++;
      if (p.tamamZamani) h.biten++;
    }
    if (p.tarih === bugun) { var d = programDisa_(p); d.ogrenciId = p.ogrenciId; gunluk.push(d); }
  });
  return {
    bugun: bugun,
    simdi: simdi_().slice(0, 16),
    ogrenciler: ogrenciler_().map(function (k) {
      var p = profiller[k.id] || {};
      return {
        id: k.id, kullaniciAdi: k.kullaniciAdi, grup: k.grup, aktif: k.aktif === '1',
        ad: p.adSoyad || k.etiket, sinif: p.sinif || '', okul: p.okul || '', profilVar: !!p.adSoyad,
        hedef: p.hedef || '', baslangicTarihi: p.baslangicTarihi || '',
        hafta: hafta[k.id] || { toplam: 0, biten: 0 }
      };
    }),
    hedefler: hedefler_(null).map(function (h) { delete h.ilerlemeler; return h; }),
    randevular: randevular_(null).filter(function (r) { return r.durum === 'planlandi'; }),
    gunluk: gunluk
  };
}

function ogrenciDetayi_(k, hafta) {
  var ayrim = cizelgeAyir_(tablo_('Program').filter(function(p){return p.ogrenciId === k.id;}));
  var donemler=programDonemleri_(k.id,ayrim.program), bas=programVarsayilan_(donemler,bugun_()), aralik=programAraligi_(hafta||bas);
  return {
    programDonemleri:donemler, programVarsayilan:bas, programGrup:k.grup,
    gelisimSurum: 1,
    denemeler: akademikKayitlar_('DenemeSonuclari', k.id),
    konular: akademikKayitlar_('KonuTakibi', k.id),
    sablonlar: tablo_('PlanSablonlari').filter(function(x){return x.silindi!=='1';}).map(function(x){return {id:x.id,ad:x.ad};}),
    bugun: bugun_(),
    programBas: aralik.bas,
    programBit: aralik.bit,
    ogrenci: { id: k.id, kullaniciAdi: k.kullaniciAdi, etiket: k.etiket, grup: k.grup, aktif: k.aktif === '1' },
    profil: profil_(k.id),
    hedefler: hedefler_(k.id),
    program: ayrim.program.filter(function(p){return p.tarih >= aralik.bas && p.tarih <= aralik.bit;}).map(programDisa_),
    gorevler: ayrim.gorevler.map(programDisa_),
    randevular: randevular_(k.id),
    notlar: tablo_('Notlar').filter(function (n) { return n.ogrenciId === k.id; })
      .map(function (n) { return { id: n.id, tarih: n.tarih, metin: n.metin }; })
      .sort(function (a, b) { return a.tarih < b.tarih ? 1 : -1; })
  };
}

function ogrenciEkle_(v) {
  var ad = yeniKullaniciAdi_(v.kullaniciAdi, '');
  var sifre = geciciSifre_();
  var k = kullaniciOlustur_(ad, sifre, 'ogrenci', grup_(v.grup), metin_(v.etiket, 80, 'Öğrenci adı'));
  return { id: k.id, kullaniciAdi: ad, sifre: sifre };
}

function yeniKullaniciAdi_(d, kendiId) {
  var ad = kullaniciAdiSadelestir_(d);
  if (!/^[a-z0-9._-]{3,30}$/.test(ad)) throw hata_('Kullanıcı adı 3-30 karakter olmalı; yalnızca küçük harf (Türkçe harfsiz), rakam, nokta ve tire içerebilir.');
  if (tablo_('Kullanicilar').some(function (k) { return k.kullaniciAdi === ad && k.id !== kendiId; })) throw hata_('Bu kullanıcı adı zaten kullanılıyor.');
  return ad;
}

/** Öğrencinin hesabı ve yalnızca kendi kayıtları kaldırılır. */
function ogrenciSil_(v, ben) {
  if (!ben || ben.rol !== 'ogretmen' || String(ben.grup).indexOf('ekip:') === 0 || (typeof ekipKurucu_ === 'function' && !ekipKurucu_(ben))) throw hata_('Yalnızca kurucu yönetici öğrenci silebilir.', 'YETKI');
  var k = ogrenci_(v.id);
  if (v.onay !== '1' || v.kullaniciAdi !== k.kullaniciAdi) throw hata_('Silme onayı geçersiz. Listeyi yenileyip tekrar deneyin.');
  // Önce tüm ilgili kayıtları oku; eksik tablolar varsa yazma başlamadan hata yakalanır.
  var silinecek = Object.keys(TABLOLAR).filter(function(ad) {
    return ad === 'Profiller' || TABLOLAR[ad].indexOf('ogrenciId') >= 0;
  }).map(function(ad) {
    return {ad:ad, kayitlar:tabloyuOku_(ad).filter(function(x) {
      return ad === 'Profiller' ? x.id === k.id : x.ogrenciId === k.id;
    })};
  });
  // Yarım kalan işlemde öğrenci giriş yapamaz; yönetici aynı silme işlemini tekrar çalıştırabilir.
  guncelle_('Kullanicilar', k, {aktif:'0',sifreSurum:String((Number(k.sifreSurum)||0)+1)});
  SpreadsheetApp.flush();
  silinecek.forEach(function(x){silCok_(x.ad,x.kayitlar);});
  sil_('Kullanicilar', k);
  CacheService.getScriptCache().remove(girisAnahtari_(k.kullaniciAdi));
  return {id:k.id};
}

function ogrenciGuncelle_(v) {
  var k = ogrenci_(v.id);
  var yeni = {
    kullaniciAdi: yeniKullaniciAdi_(v.kullaniciAdi, k.id), grup: grup_(v.grup),
    etiket: metin_(v.adSoyad, 80, 'İsim soyisim'), aktif: v.aktif === '1' ? '1' : '0'
  };
  // Öğrenci bilgilerini henüz girmediyse ve öğretmen de boş bıraktıysa, ilk girişte öğrenciye sorulmaya devam eder.
  var doldu = ['okul', 'sinif', 'hedef', 'baslangicTarihi'].some(function (a) { return String(v[a] || '').trim(); });
  if (doldu || profil_(k.id)) profilYaz_(k.id, v);
  guncelle_('Kullanicilar', k, yeni);
}

/** Öğretmen şifreyi kendisi yazabilir; boş bırakırsa rastgele oluşturulur. İki durumda da öğrenci ilk girişte değiştirir. */
function ogrenciSifreSifirla_(v) {
  var k = ogrenci_(v.id);
  var sifre = String(v.sifre || '').trim();
  if (sifre && (sifre.length < 8 || sifre.length > 100)) throw hata_('Şifre en az 8 karakter olmalı.');
  sifre = sifre || geciciSifre_();
  sifreYaz_(k, sifre, true);
  // Şifresini unutan öğrenci çoğunlukla hatalı denemelerden kilitlenmiştir; kilidi de kaldır.
  CacheService.getScriptCache().remove(girisAnahtari_(k.kullaniciAdi));
  return { id: k.id, kullaniciAdi: k.kullaniciAdi, sifre: sifre };
}

function notEkle_(v) {
  ekle_('Notlar', {
    id: Utilities.getUuid(), ogrenciId: ogrenci_(v.ogrenciId).id, tarih: tarih_(v.tarih, 'Tarih'),
    metin: metin_(v.metin, 10000, 'Not'), olusturma: simdi_()
  });
}

function notGuncelle_(v) {
  guncelle_('Notlar', bul_('Notlar', v.id), { tarih: tarih_(v.tarih, 'Tarih'), metin: metin_(v.metin, 10000, 'Not') });
}

function hedefEkle_(v) {
  var tur = ['soru', 'deneme', 'diger'].indexOf(v.tur) >= 0 ? v.tur : 'diger';
  var bas = tarih_(v.baslangic, 'Başlangıç');
  var bit = tarih_(v.bitis, 'Bitiş');
  if (bit < bas) throw hata_('Bitiş tarihi başlangıçtan önce olamaz.');
  var miktar = v.miktar === '' || v.miktar == null ? '' : sayi_(v.miktar, 1, 100000, 'Miktar');
  if (tur !== 'diger' && !miktar) throw hata_('Soru ve deneme hedeflerinde miktar yazmalısınız.');
  ekle_('Hedefler', {
    id: Utilities.getUuid(), ogrenciId: ogrenci_(v.ogrenciId).id, tur: tur,
    baslik: metin_(v.baslik, 150, 'Başlık'), aciklama: metin_(v.aciklama, 1000), miktar: miktar,
    birim: { soru: 'soru', deneme: 'deneme', diger: 'adet' }[tur], baslangic: bas, bitis: bit,
    tamamZamani: '', olusturma: simdi_()
  });
}

function hedefSureDegistir_(v) {
  var h = bul_('Hedefler', v.id);
  var bit = tarih_(v.bitis, 'Bitiş');
  if (bit < h.baslangic) throw hata_('Bitiş tarihi başlangıçtan önce olamaz.');
  guncelle_('Hedefler', h, { bitis: bit });
}

function hedefSil_(v) {
  var h = bul_('Hedefler', v.id);
  silCok_('Ilerlemeler', tablo_('Ilerlemeler').filter(function (i) { return i.hedefId === h.id; }));
  sil_('Hedefler', h);
}

function randevuEkle_(v) {
  var saat = String(v.saat || '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(saat)) throw hata_('Saat geçerli değil.');
  ekle_('Randevular', {
    id: Utilities.getUuid(), ogrenciId: ogrenci_(v.ogrenciId).id, zaman: tarih_(v.tarih, 'Tarih') + ' ' + saat,
    konu: metin_(v.konu, 200), durum: 'planlandi', olusturma: simdi_()
  });
}

function randevuDurum_(v) {
  if (['planlandi', 'yapildi', 'iptal'].indexOf(v.durum) < 0) throw hata_('Durum geçerli değil.');
  guncelle_('Randevular', bul_('Randevular', v.id), { durum: v.durum });
}

function programEkle_(v) {
  ekle_('Program', {
    id: Utilities.getUuid(), ogrenciId: ogrenci_(v.ogrenciId).id, tarih: tarih_(v.tarih, 'Gün'),
    ders: metin_(v.ders, 80, 'Ders'), sureDk: sayi_(v.sureDk, 5, 900, 'Süre (dakika)'),
    konu: metin_(v.konu, 150), aciklama: metin_(v.aciklama, 500), tamamZamani: '', olusturma: simdi_()
  });
}

function programKopyala_(v) {
  var k = ogrenci_(v.ogrenciId);
  var bu = tarih_(v.hafta, 'Hafta');
  var sonraki = gunEkle_(bu, 7);
  var kaynak = programHaftasi_(k.id, bu);
  if (!kaynak.length) throw hata_('Bu haftada kopyalanacak görev yok.');
  if (programHaftasi_(k.id, sonraki).length) throw hata_('Sonraki haftada zaten görev var. Üzerine kopyalanmadı.');
  programDonemKaydet_(k.id,sonraki,cizelgeAyir_(tablo_('Program').filter(function(p){return p.ogrenciId===k.id;})).program,k.grup);
  ekleCok_('Program', kaynak.map(function (p) {
    return {
      id: Utilities.getUuid(), ogrenciId: k.id, tarih: gunEkle_(p.tarih, 7), ders: p.ders, sureDk: p.sureDk,
      konu: p.konu, aciklama: p.aciklama, tamamZamani: '', olusturma: simdi_()
    };
  }));
  return { hafta: sonraki };
}

/* ------------------------------------------------------------------ */
/* Ortak okuma yardımcıları                                            */
/* ------------------------------------------------------------------ */

function ogrenciler_() {
  return tablo_('Kullanicilar').filter(function (k) { return k.rol === 'ogrenci'; });
}

function ogrenci_(id) {
  var k = bul_('Kullanicilar', id);
  if (k.rol !== 'ogrenci') throw hata_('Kayıt bulunamadı.');
  return k;
}

function profil_(id) {
  var p = tablo_('Profiller').filter(function (x) { return x.id === id; })[0];
  return p ? { adSoyad: p.adSoyad, baslangicTarihi: p.baslangicTarihi, okul: p.okul, sinif: p.sinif, hedef: p.hedef } : null;
}

function hedefler_(ogrenciId) {
  var bugun = bugun_();
  var gruplu = {};
  tablo_('Ilerlemeler').forEach(function (i) { (gruplu[i.hedefId] = gruplu[i.hedefId] || []).push(i); });
  return tablo_('Hedefler').filter(function (h) { return !ogrenciId || h.ogrenciId === ogrenciId; }).map(function (h) {
    var girisler = (gruplu[h.id] || []).map(function (i) {
      return { id: i.id, tarih: i.tarih, miktar: Number(i.miktar), aciklama: i.aciklama, kayitZamani: i.kayitZamani };
    }).sort(function (a, b) { return a.tarih + a.kayitZamani < b.tarih + b.kayitZamani ? 1 : -1; });
    return {
      id: h.id, ogrenciId: h.ogrenciId, tur: h.tur, baslik: h.baslik, aciklama: h.aciklama,
      miktar: Number(h.miktar) || 0, birim: h.birim, baslangic: h.baslangic, bitis: h.bitis,
      tamamZamani: h.tamamZamani,
      toplam: girisler.reduce(function (t, i) { return t + i.miktar; }, 0),
      durum: h.tamamZamani ? 'tamamlandi' : bugun > h.bitis ? 'suresiDoldu' : 'devam',
      ilerlemeler: girisler
    };
  }).sort(function (a, b) { return a.bitis < b.bitis ? -1 : a.bitis > b.bitis ? 1 : 0; });
}

function toplam_(hedefId) {
  return tablo_('Ilerlemeler').filter(function (i) { return i.hedefId === hedefId; })
    .reduce(function (t, i) { return t + Number(i.miktar); }, 0);
}

/** Haftalar arasında beklemeden gezilsin diye istenen haftanın 4 hafta öncesi ve sonrası da gönderilir. */
// Dönem tarihleri ve renk seçimi ayrı kaydedilir; mevcut ders satırlarının tarihleri değişmez.
function programDonemleri_(id,program,mevcut){
  var liste=(mevcut||tablo_('ProgramDonemleri').filter(function(p){return p.ogrenciId===id;})).map(function(p){return {bas:p.bas,okulRengi:p.okulRengi==='1',eski:p.eski==='1'};});
  var bilinen=liste.slice(), baslar=Object.create(null);
  liste.forEach(function(p){baslar[p.bas]=true;});
  (program||[]).forEach(function(p){
    if(bilinen.some(function(d){return p.tarih>=d.bas&&p.tarih<=gunEkle_(d.bas,6);}))return;
    var bas=pazartesi_(p.tarih);if(!baslar[bas]){baslar[bas]=true;liste.push({bas:bas,okulRengi:true,eski:true});}
  });
  return liste.sort(function(a,b){return a.bas.localeCompare(b.bas);});
}
function programVarsayilan_(donemler,bugun){
  var guncel=donemler.filter(function(d){return d.bas<=bugun&&gunEkle_(d.bas,6)>=bugun;}).sort(function(a,b){return Number(a.eski)-Number(b.eski)||b.bas.localeCompare(a.bas);});
  if(guncel.length)return guncel[0].bas;
  var gelecek=donemler.find(function(d){return !d.eski&&d.bas>bugun&&d.bas<=gunEkle_(bugun,7);});
  return gelecek?gelecek.bas:pazartesi_(bugun);
}
function programDonemKaydet_(id,bas,program,grup){
  var mevcut=tabloyuOku_('ProgramDonemleri').filter(function(p){return p.ogrenciId===id;}), donemler=programDonemleri_(id,program,mevcut);
  if(!donemler.some(function(p){return p.bas===bas;}))donemler.push({bas:bas,okulRengi:grup==='teknobil',eski:false});
  var yeni=donemler.filter(function(d){return !mevcut.some(function(p){return p.bas===d.bas;});}).map(function(d){return {id:Utilities.getUuid(),ogrenciId:id,bas:d.bas,okulRengi:d.okulRengi?'1':'0',eski:d.eski?'1':'0'};});
  ekleCok_('ProgramDonemleri',yeni);
}
function programAraligi_(hafta) {
  var p = tarih_(hafta || bugun_(),'Başlangıç tarihi');
  return { bas: gunEkle_(p, -28), bit: gunEkle_(p, 34) };
}

// Eski, saatsiz görevler mevcut satırlarında kalır; yalnızca çizelge hücreleri programa girer.
var CIZELGE_SAATLER_ = ['09:00–09:40','10:00–10:40','10:50–11:30','11:40–12:20','13:10–13:50','14:00–14:40','14:50–15:30','15:40–16:20','16:30–17:10','17:20–18:00','19:00–20:00','20:00–21:00','21:00–22:00','22:00–23:00','23:00–00:00'];
function cizelgeSatiriMi_(p) {
  var i = CIZELGE_SAATLER_.indexOf(p.ders);
  return i >= 0 && !!p.konu && !p.aciklama && Number(p.sureDk) === (i < 10 ? 40 : 60);
}
function cizelgeAyir_(satirlar) {
  var program = [], gorevler = [], dolu = Object.create(null);
  satirlar.forEach(function(p) {
    var anahtar = [p.ogrenciId,p.tarih,p.ders].join('|');
    if(cizelgeSatiriMi_(p) && !dolu[anahtar]) { dolu[anahtar]=true; program.push(p); }
    else gorevler.push(p);
  });
  return {program:program,gorevler:gorevler};
}
function gorevEkle_(v) {
  var id = ogrenci_(v.ogrenciId).id;
  ekle_('Program', {id:Utilities.getUuid(),ogrenciId:id,tarih:tarih_(v.tarih,'Gün'),
    ders:metin_(v.ders,80,'Görev'),konu:'',aciklama:metin_(v.aciklama,500),
    sureDk:'0',tamamZamani:'',olusturma:simdi_()});
}
function gorevSil_(v) {
  var p = bul_('Program',v.id);
  var ayrim = cizelgeAyir_(tablo_('Program').filter(function(x){return x.ogrenciId===p.ogrenciId;}));
  if(!ayrim.gorevler.some(function(g){return g.id===p.id;})) throw hata_('Çizelge kaydı görevler bölümünden silinemez.');
  sil_('Program',p);
}
function program_(ogrenciId, bas, bit) {
  return cizelgeAyir_(tablo_('Program').filter(function(p){return p.ogrenciId === ogrenciId;})).program.filter(function (p) {
    return p.tarih >= bas && p.tarih <= bit;
  }).map(programDisa_);
}

function programHaftasi_(ogrenciId, pazartesi) {
  return program_(ogrenciId, pazartesi, gunEkle_(pazartesi, 6));
}

function programDisa_(p) {
  if (!BELLEK_.sonucHarita) {
    BELLEK_.sonucHarita = Object.create(null);
    tablo_('CalismaSonuclari').forEach(function(x){BELLEK_.sonucHarita[x.id]=x;});
  }
  var r=BELLEK_.sonucHarita[p.id];
  var sonuc = r && r.ogrenciId===p.ogrenciId ? {ders:r.ders,konu:r.konu,toplam:Number(r.toplam),dogru:Number(r.dogru),yanlis:Number(r.yanlis)} : null;
  return { sonuc:sonuc, id: p.id, tarih: p.tarih, ders: p.ders, sureDk: Number(p.sureDk), konu: p.konu, aciklama: p.aciklama, tamamZamani: p.tamamZamani };
}

function randevular_(ogrenciId) {
  return tablo_('Randevular').filter(function (r) { return !ogrenciId || r.ogrenciId === ogrenciId; })
    .map(function (r) { return { id: r.id, ogrenciId: r.ogrenciId, zaman: r.zaman, konu: r.konu, durum: r.durum }; })
    .sort(function (a, b) { return a.zaman < b.zaman ? -1 : 1; });
}

/* ------------------------------------------------------------------ */
/* Tablo erişimi                                                       */
/* ------------------------------------------------------------------ */

var BELLEK_ = {};

function sayfa_(ad) {
  if (!BELLEK_.defter) {
    var id = PropertiesService.getScriptProperties().getProperty('TABLO_ID');
    if (!id) throw hata_('Panel henüz kurulmadı.');
    BELLEK_.defter = SpreadsheetApp.openById(id);
  }
  return BELLEK_.defter.getSheetByName(ad);
}

function tablo_(ad) {
  if (BELLEK_[ad]) return BELLEK_[ad];
  var hazir = onbellektenOku_(ad);
  if (hazir) return BELLEK_[ad] = hazir;
  isaretle_('okunan', ad);
  return tabloyuOku_(ad);
}

function tabloyuOku_(ad) {
  var sayfa = sayfa_(ad);
  if (!sayfa && yeniTabloMu_(ad)) return BELLEK_[ad]=[];
  var son = sayfa.getLastRow();
  var sutunlar = TABLOLAR[ad];
  var degerler = son > 1 ? sayfa.getRange(2, 1, son - 1, sutunlar.length).getValues() : [];
  BELLEK_[ad] = degerler.map(function (satir, i) {
    var o = { _satir: i + 2 };
    sutunlar.forEach(function (s, j) { o[s] = okunan_(satir[j]); });
    return o;
  }).filter(function (o) { return o.id; });
  return BELLEK_[ad];
}

function okunan_(d) {
  if (d instanceof Date) return Utilities.formatDate(d, DILIM, 'yyyy-MM-dd');
  return String(d).replace(/^ /, '');
}

/** "=" gibi işaretlerle başlayan metinler tabloda formül olarak çalışmasın diye başa boşluk konur. */
function yazilan_(d) {
  d = d == null ? '' : String(d);
  return /^[=+\-@'\s]/.test(d) ? ' ' + d : d;
}

function satirlariYaz_(ad, satirNo, kayitlar) {
  kirlet_(ad);
  sayfa_(ad).getRange(satirNo, 1, kayitlar.length, TABLOLAR[ad].length).setNumberFormat('@')
    .setValues(kayitlar.map(function (o) { return TABLOLAR[ad].map(function (s) { return yazilan_(o[s]); }); }));
}

function ekle_(ad, o) { return ekleCok_(ad, [o])[0]; }

function ekleCok_(ad, kayitlar) {
  if (!kayitlar.length) return [];
  var liste = tablo_(ad);
  var sayfa = sayfa_(ad);
  if (!sayfa && yeniTabloMu_(ad)) {
    sayfa = BELLEK_.defter.insertSheet(ad);
    sayfa.getRange(1,1,1,TABLOLAR[ad].length).setNumberFormat('@').setValues([TABLOLAR[ad]]);
    sayfa.setFrozenRows(1);
  }
  var satirNo = sayfa.getLastRow() + 1;
  if (satirNo + kayitlar.length - 1 > sayfa.getMaxRows()) sayfa.insertRowsAfter(sayfa.getMaxRows(), 200 + kayitlar.length);
  var yeniler = kayitlar.map(function (o, i) {
    var yeni = { _satir: satirNo + i };
    TABLOLAR[ad].forEach(function (s) { yeni[s] = o[s] == null ? '' : String(o[s]); });
    return yeni;
  });
  satirlariYaz_(ad, satirNo, yeniler);
  yeniler.forEach(function (y) { liste.push(y); });
  return yeniler;
}

function satirdakiId_(ad, satirNo) {
  // Satır silindiyse numara tablonun dışında kalabilir; o zaman okuma hata verir.
  try { return String(sayfa_(ad).getRange(satirNo, 1, 1, 1).getValues()[0][0]); } catch (e) { return ''; }
}

function guncelle_(ad, kayit, degisiklik) {
  // Tabloda elle satır silinmiş olabilir: yazmadan önce satırın hâlâ bu kayda ait olduğuna bakılır.
  if (satirdakiId_(ad, kayit._satir) !== kayit.id) {
    var taze = tabloyuOku_(ad);
    var sira = taze.map(function (x) { return x.id; }).indexOf(kayit.id);
    if (sira < 0) { kirlet_(ad); throw hata_('Kayıt bulunamadı.'); }
    Object.assign(kayit, taze[sira]);
    taze[sira] = kayit;
  }
  Object.keys(degisiklik).forEach(function (s) { kayit[s] = String(degisiklik[s]); });
  satirlariYaz_(ad, kayit._satir, [kayit]);
}

function sil_(ad, kayit) { silCok_(ad, [kayit]); }

function silCok_(ad, kayitlar) {
  if (!kayitlar.length) return;
  var sayfa = sayfa_(ad);
  var silinecek = {};
  kayitlar.forEach(function (x) { silinecek[x.id] = true; });
  // Satır numaraları tablodan taze okunur; alttan yukarı silinir ki kaymasın.
  var idler = sayfa.getRange(2, 1, sayfa.getLastRow() - 1, 1).getValues();
  kirlet_(ad);
  for (var i = idler.length - 1; i >= 0; i--) {
    if (!silinecek[idler[i][0]]) continue;
    var son = i;
    while (i > 0 && silinecek[idler[i - 1][0]]) i--;
    sayfa.deleteRows(i + 2, son - i + 1);
  }
  var satirlar = {};
  idler.filter(function (x) { return !silinecek[x[0]]; }).forEach(function (x, n) { satirlar[x[0]] = n + 2; });
  BELLEK_[ad] = tablo_(ad).filter(function (x) { return satirlar[x.id]; });
  BELLEK_[ad].forEach(function (x) { x._satir = satirlar[x.id]; });
}

/* --- Tabloların hızlı kopyası (E-Tabloyu her istekte açmamak için) --- */

var PARCA = 30000;

function onbellekAdi_(ad) { return 't_' + ad; }

function isaretle_(tur, ad) { (BELLEK_[tur] = BELLEK_[tur] || {})[ad] = true; }

/** Tabloya yazmadan hemen önce kopya silinir; yarım kalan bir işlem eski veri bırakmaz. */
function kirlet_(ad) {
  if (BELLEK_.kirli && BELLEK_.kirli[ad]) return;
  CacheService.getScriptCache().remove(onbellekAdi_(ad));
  isaretle_('kirli', ad);
}

function onbellektenOku_(ad) {
  if (BELLEK_.kirli && BELLEK_.kirli[ad]) return null;
  var onbellek = CacheService.getScriptCache();
  if (!BELLEK_.kopyalar) BELLEK_.kopyalar = onbellek.getAll(Object.keys(TABLOLAR).map(onbellekAdi_));
  var bas = BELLEK_.kopyalar[onbellekAdi_(ad)];
  if (!bas) return null;
  try {
    if (bas.charAt(0) === '#') {
      var b = bas.split('#');
      var adlar = [];
      for (var i = 0; i < Number(b[2]); i++) adlar.push(onbellekAdi_(ad) + '_' + b[1] + '_' + i);
      var parcalar = onbellek.getAll(adlar);
      if (adlar.some(function (a) { return !parcalar[a]; })) return null;
      bas = adlar.map(function (a) { return parcalar[a]; }).join('');
    }
    return JSON.parse(bas).map(function (satir) {
      var o = { _satir: satir[0] };
      TABLOLAR[ad].forEach(function (s, j) { o[s] = satir[j + 1]; });
      return o;
    });
  } catch (e) { return null; }
}

/** Kopyalar yalnızca kilit altında yazılır; okuyan biri, o sırada yazılmış yeni veriyi eskisiyle ezemez. */
function onbellegeYaz_(kilitli) {
  var adlar = Object.keys(Object.assign({}, BELLEK_.okunan, kilitli ? BELLEK_.kirli : {}));
  BELLEK_.okunan = {};
  if (!adlar.length) return;
  var onbellek = CacheService.getScriptCache();
  var kilit = null;
  try {
    if (!kilitli) {
      kilit = LockService.getScriptLock();
      if (!kilit.tryLock(1)) { kilit = null; return; }
      var var_ = onbellek.getAll(adlar.map(onbellekAdi_));
      adlar = adlar.filter(function (ad) { return !var_[onbellekAdi_(ad)]; });
    }
    var yaz = {};
    adlar.forEach(function (ad) {
      var m = JSON.stringify(BELLEK_[ad].map(function (o) { return [o._satir].concat(TABLOLAR[ad].map(function (s) { return o[s]; })); }));
      if (m.length <= PARCA) { yaz[onbellekAdi_(ad)] = m; return; }
      var damga = Utilities.getUuid();
      var n = Math.ceil(m.length / PARCA);
      if (n > 60) return;
      for (var i = 0; i < n; i++) yaz[onbellekAdi_(ad) + '_' + damga + '_' + i] = m.substr(i * PARCA, PARCA);
      yaz[onbellekAdi_(ad)] = '#' + damga + '#' + n;
    });
    if (Object.keys(yaz).length) onbellek.putAll(yaz, 1200);
  } catch (e) {
    console.error(e);
  } finally {
    if (kilit) kilit.releaseLock();
  }
}

function bul_(ad, id) {
  var k = tablo_(ad).filter(function (x) { return x.id === String(id || ''); })[0];
  if (!k) throw hata_('Kayıt bulunamadı.');
  return k;
}

/* ------------------------------------------------------------------ */
/* Şifre ve imza                                                       */
/* ------------------------------------------------------------------ */

function sahipMi_() {
  var kisi = Session.getActiveUser().getEmail();
  if (!kisi || kisi !== Session.getEffectiveUser().getEmail()) throw new Error('Bu işlemi yalnızca panelin sahibi yapabilir.');
}

function gizliAnahtar_() {
  var a = PropertiesService.getScriptProperties().getProperty('GIZLI_ANAHTAR');
  if (!a) throw hata_('Panel henüz kurulmadı.');
  return a;
}

function imza_(metin) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(metin, gizliAnahtar_(), Utilities.Charset.UTF_8));
}

function ozet_(sifre, tuz) {
  var anahtar = gizliAnahtar_();
  var o = tuz + '|' + sifre;
  for (var i = 0; i < OZET_TUR; i++) {
    o = Utilities.base64Encode(Utilities.computeHmacSha256Signature(o + '|' + tuz, anahtar, Utilities.Charset.UTF_8));
  }
  return o;
}

function esitMi_(a, b) {
  a = String(a); b = String(b);
  var fark = a.length ^ b.length;
  for (var i = 0; i < a.length; i++) fark |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return fark === 0;
}

function geciciSifre_() {
  var harfler = 'abcdefghjkmnpqrstuvwxyz23456789';
  // getUuid güvenli rastgele üretir; imzadan geçirip baytlara çeviriyoruz.
  var bayt = Utilities.computeHmacSha256Signature(Utilities.getUuid() + Utilities.getUuid(), Utilities.getUuid(), Utilities.Charset.UTF_8);
  var s = '';
  for (var i = 0; i < 10; i++) s += harfler.charAt((bayt[i] & 255) % harfler.length);
  return s;
}

function kullaniciOlustur_(ad, sifre, rol, grup, etiket) {
  var tuz = Utilities.getUuid();
  return ekle_('Kullanicilar', {
    id: Utilities.getUuid(), kullaniciAdi: ad, sifreOzet: ozet_(sifre, tuz), tuz: tuz, sifreSurum: '1',
    rol: rol, grup: grup, etiket: etiket, aktif: '1', sifreDegismeli: '1', olusturma: simdi_()
  });
}

function sifreYaz_(k, sifre, degismeli) {
  var tuz = Utilities.getUuid();
  // Sürüm artınca eski oturumların hepsi kapanır.
  guncelle_('Kullanicilar', k, {
    tuz: tuz, sifreOzet: ozet_(sifre, tuz), sifreSurum: Number(k.sifreSurum) + 1, sifreDegismeli: degismeli ? '1' : '0'
  });
}

/* ------------------------------------------------------------------ */
/* Doğrulama ve tarih                                                  */
/* ------------------------------------------------------------------ */

function hata_(mesaj, kod) {
  var e = new Error(mesaj);
  e.kullaniciya = true;
  e.kod = kod;
  return e;
}

function metin_(d, enFazla, zorunluAd) {
  d = String(d == null ? '' : d).trim();
  if (zorunluAd && !d) throw hata_(zorunluAd + ' boş bırakılamaz.');
  if (d.length > enFazla) throw hata_((zorunluAd || 'Metin') + ' en fazla ' + enFazla + ' karakter olabilir.');
  return d;
}

function sayi_(d, enAz, enFazla, ad) {
  var s = Number(d);
  if (d === '' || d == null || Math.floor(s) !== s || s < enAz || s > enFazla) throw hata_(ad + ' ' + enAz + ' ile ' + enFazla + ' arasında bir tam sayı olmalı.');
  return s;
}

function tarih_(d, ad) {
  d = String(d || '');
  var t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00Z') : null;
  if (!t || isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== d) throw hata_(ad + ' geçerli değil.');
  return d;
}

function grup_(g) {
  if (g !== 'teknobil' && g !== 'ozel') throw hata_('Öğrenci grubu seçilmeli.');
  return g;
}

/** "8a", "8-A", "8 / a" hepsi "8/A" olur; böylece aynı sınıf ikiye bölünmez. */
function sinif_(s) {
  var b = s.replace(/i/g, 'İ').toUpperCase();
  var m = b.match(/^(\d{1,2})\s*[.\/\- ]?\s*(?:SINIF\s*)?([A-ZÇĞİÖŞÜ])?$/);
  return m ? m[1] + (m[2] ? '/' + m[2] : '') : s;
}

function kullaniciAdiSadelestir_(s) {
  return String(s || '').trim().replace(/[İIı]/g, 'i').toLowerCase();
}

function simdi_() { return Utilities.formatDate(new Date(), DILIM, 'yyyy-MM-dd HH:mm:ss'); }
function bugun_() { return simdi_().slice(0, 10); }

function gunEkle_(d, n) {
  var t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

function pazartesi_(d) {
  d = tarih_(d, 'Hafta');
  return gunEkle_(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
}

function haftaKaydet_(v) {
  var id = ogrenci_(v.ogrenciId).id, bas = tarih_(v.hafta, 'Hafta'), son = gunEkle_(bas, 6);
  if (!Array.isArray(v.satirlar) || !Array.isArray(v.onceki)) throw hata_('Hafta veya görev listesi geçersiz.');
  var tum = tabloyuOku_('Program');
  var eski = cizelgeAyir_(tum.filter(function(p){return p.ogrenciId === id;})).program.filter(function(p){return p.tarih >= bas && p.tarih <= son;});
  function imza(p){return [p.id,p.tarih,p.ders,Number(p.sureDk),p.konu,p.aciklama,p.tamamZamani];}
  if(JSON.stringify(eski.map(imza)) !== JSON.stringify(v.onceki.map(imza)))
    throw hata_('Program değişmiş. Pencereyi kapatıp güncel haftayı kontrol edin.', 'CAKISMA');
  var once = {}, kalan = {}, yeni = [], zaman = simdi_(), dolu = Object.create(null);
  eski.forEach(function(p){once[p.id]=p;});
  v.satirlar.forEach(function(x){
    var p = x.id ? once[x.id] : null;
    if(x.id && (!Object.prototype.hasOwnProperty.call(once,x.id) || kalan[x.id])) throw hata_('Görev eşleşmedi.');
    var g = {id:p?p.id:Utilities.getUuid(),ogrenciId:id,tarih:tarih_(x.tarih,'Gün'),ders:metin_(x.ders,80,'Ders'),
      konu:metin_(x.konu,150),aciklama:metin_(x.aciklama,500),sureDk:String(sayi_(x.sureDk,5,900,'Süre')),
      tamamZamani:p?p.tamamZamani:'',olusturma:p?p.olusturma:zaman};
    if(g.tarih<bas || g.tarih>son || (p && g.tarih!==p.tarih)) throw hata_('Görev seçilen haftada kendi gününde kalmalı.');
    var anahtar = g.tarih+'|'+g.ders;
    if(!cizelgeSatiriMi_(g) || dolu[anahtar]) throw hata_('Çizelgede geçersiz veya yinelenen saat.');
    dolu[anahtar]=true;
    if(p) kalan[p.id]=g; else yeni.push(g);
  });
  var sil=[], degisen=[];
  eski.forEach(function(p){
    var g=kalan[p.id];
    if(g && JSON.stringify(imza(g))===JSON.stringify(imza(p))) return;
    // Tamamlanan ders yalnızca öğretmenin açık kaldırma listesiyle silinebilir.
    if(p.tamamZamani && (g || !Array.isArray(v.kaldirilanIds) || v.kaldirilanIds.indexOf(p.id)<0))
      throw hata_('Tamamlanmış görev değiştirilemez.');
    if(!g) sil.push(p); else degisen.push([p,g]);
  });
  // Önce dönem bilgisini sakla, sonra yalnız seçili tarihlerdeki görevleri yaz.
  programDonemKaydet_(id,bas,cizelgeAyir_(tum.filter(function(p){return p.ogrenciId===id;})).program,ogrenci_(id).grup);
  ekleCok_('Program',yeni);
  degisen.forEach(function(c){Object.assign(c[0],c[1]);satirlariYaz_('Program',c[0]._satir,[c[0]]);});
  silCok_('Program',sil);
  return {hafta:bas,adet:v.satirlar.length};
}


/* Akademik kayıtlar: mevcut sayfalara ve öğrenci yetkilerine dokunmadan eklenen tablolar. */
function yeniTabloMu_(ad) {
  return ['CalismaSonuclari','DenemeSonuclari','KonuTakibi','PlanSablonlari','ProgramDonemleri'].indexOf(ad)>=0;
}
function akademikKayitlar_(ad,id) {
  return tablo_(ad).filter(function(x){return x.ogrenciId===id && x.silindi!=='1';}).map(function(x){
    var y={}; TABLOLAR[ad].forEach(function(k){if(k!=='ogrenciId' && k!=='silindi') y[k]=x[k];});
    if(ad==='DenemeSonuclari') ['toplam','dogru','yanlis'].forEach(function(k){y[k]=Number(y[k]);});
    return y;
  }).sort(function(a,b){return (b.tarih||b.guncelleme).localeCompare(a.tarih||a.guncelleme);});
}
function soruSayilari_(v) {
  var t=sayi_(v.toplam,1,10000,'Toplam soru'),d=sayi_(v.dogru,0,t,'Doğru'),y=sayi_(v.yanlis,0,t,'Yanlış');
  if(d+y>t) throw hata_('Doğru ve yanlış toplamı soru sayısını aşamaz.');
  return {toplam:t,dogru:d,yanlis:y};
}
function sonucKaydet_(v,ben) {
  var p=bul_('Program',v.id);
  if(p.ogrenciId!==ben.id || !cizelgeSatiriMi_(p) || !p.tamamZamani || p.tarih>bugun_()) throw hata_('Yalnızca tamamladığınız kendi dersinizin sonucunu kaydedebilirsiniz.');
  var r=Object.assign(soruSayilari_(v),{ders:metin_(v.ders,80,'Ders'),konu:metin_(v.konu,150,'Konu'),guncelleme:simdi_()});
  var eski=tablo_('CalismaSonuclari').find(function(x){return x.id===p.id;});
  if(eski) {if(eski.ogrenciId!==ben.id)throw hata_('Kayıt bulunamadı.');guncelle_('CalismaSonuclari',eski,r);}
  else ekle_('CalismaSonuclari',Object.assign(r,{id:p.id,ogrenciId:ben.id}));
  delete BELLEK_.sonucHarita;
}
function akademikOgrenci_(v,ben) {
  return ben.rol==='ogrenci'?ben.id:ogrenci_(v.ogrenciId).id;
}
function denemeKaydet_(v,ben) {
  var id=akademikOgrenci_(v,ben),t=tarih_(v.tarih,'Deneme tarihi');
  if(t>bugun_())throw hata_('Gelecek tarihli deneme sonucu girilemez.');
  if(['TYT','AYT'].indexOf(v.tur)<0)throw hata_('TYT veya AYT seçin.');
  var r=Object.assign(soruSayilari_(v),{ogrenciId:id,tarih:t,tur:v.tur,ad:metin_(v.ad,120,'Deneme adı'),ders:metin_(v.ders,80,'Test/ders'),guncelleme:simdi_()});
  if(v.id){
    var e=bul_('DenemeSonuclari',v.id);
    if(e.ogrenciId!==id || e.silindi==='1')throw hata_('Kayıt bulunamadı.');
    guncelle_('DenemeSonuclari',e,r);
  }else{
    if(tablo_('DenemeSonuclari').some(function(x){return x.silindi!=='1' && x.ogrenciId===id && x.tarih===t && x.tur===r.tur && x.ad===r.ad && x.ders===r.ders;}))throw hata_('Bu deneme/test zaten kayıtlı. Mevcut kaydı düzenleyin.');
    ekle_('DenemeSonuclari',Object.assign(r,{id:Utilities.getUuid(),silindi:''}));
  }
}
function denemeSil_(v,ben) {
  var e=bul_('DenemeSonuclari',v.id);
  if(e.ogrenciId!==akademikOgrenci_(v,ben))throw hata_('Kayıt bulunamadı.');
  guncelle_('DenemeSonuclari',e,{silindi:'1'});
}
function konuKaydet_(v) {
  var id=ogrenci_(v.ogrenciId).id;
  if(['bekliyor','calisiyor','tamam'].indexOf(v.durum)<0)throw hata_('Geçersiz konu durumu.');
  var r={ogrenciId:id,ders:metin_(v.ders,80,'Ders'),konu:metin_(v.konu,150,'Konu'),durum:v.durum,guncelleme:simdi_()};
  if(v.id){var e=bul_('KonuTakibi',v.id);if(e.ogrenciId!==id || e.silindi==='1')throw hata_('Kayıt bulunamadı.');guncelle_('KonuTakibi',e,r);}
  else ekle_('KonuTakibi',Object.assign(r,{id:Utilities.getUuid(),silindi:''}));
}
function konuSil_(v) {var e=bul_('KonuTakibi',v.id);guncelle_('KonuTakibi',e,{silindi:'1'});}
function sablonKaydet_(v) {
  var id=ogrenci_(v.ogrenciId).id,hafta=tarih_(v.hafta,'Hafta'),ad=metin_(v.ad,80,'Şablon adı');
  var list=program_(id,hafta,gunEkle_(hafta,6)).map(function(p){return {gun:Math.round((Date.parse(p.tarih)-Date.parse(hafta))/86400000),ders:p.ders,konu:p.konu,sureDk:p.sureDk};});
  if(!list.length)throw hata_('Önce dolu bir haftalık program oluşturun.');
  ekle_('PlanSablonlari',{id:Utilities.getUuid(),ad:ad,satirlar:JSON.stringify(list),silindi:'',olusturma:simdi_()});
}
function sablonUygula_(v) {
  var id=ogrenci_(v.ogrenciId).id,hafta=tarih_(v.hafta,'Hafta'),s=bul_('PlanSablonlari',v.sablonId);
  if(s.silindi==='1')throw hata_('Geçersiz şablon veya hafta.');
  var list=JSON.parse(s.satirlar),dolu=Object.create(null);
  tablo_('Program').filter(function(p){return p.ogrenciId===id;}).forEach(function(p){dolu[p.tarih+'|'+p.ders]=true;});
  var yeni=[];
  list.forEach(function(p){
    var t=gunEkle_(hafta,p.gun),anahtar=t+'|'+p.ders;
    if(!dolu[anahtar]){dolu[anahtar]=true;yeni.push({id:Utilities.getUuid(),ogrenciId:id,tarih:t,ders:p.ders,konu:p.konu,sureDk:p.sureDk,aciklama:'',tamamZamani:'',olusturma:simdi_()});}
  });
  if(!yeni.length)throw hata_('Bu haftada şablon için boş saat kalmadı.');
  programDonemKaydet_(id,hafta,cizelgeAyir_(tablo_('Program').filter(function(p){return p.ogrenciId===id;})).program,ogrenci_(id).grup);
  ekleCok_('Program',yeni);
  return {adet:yeni.length};
}
