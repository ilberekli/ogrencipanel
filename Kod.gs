/**
 * Öğrenci Takip Paneli - sunucu tarafı (Google Apps Script)
 *
 * GÜVENLİK KURALI: Sonu "_" ile bitmeyen her fonksiyon tarayıcıdan çağrılabilir.
 * Bu yüzden dışarıya yalnızca doGet, doPost, api, kurulum ve ogretmenSifresiSifirla açıktır;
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
    if (kilit) SpreadsheetApp.flush();
    return { ok: true, veri: sonuc === undefined ? null : sonuc };
  } catch (e) {
    if (e && e.kullaniciya) return { ok: false, hata: e.message, kod: e.kod || '' };
    console.error(e && e.stack ? e.stack : e);
    return { ok: false, hata: 'Beklenmeyen bir hata oluştu, lütfen tekrar deneyin.', kod: 'SUNUCU' };
  } finally {
    if (kilit) kilit.releaseLock();
  }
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

  // Öğretmen
  ogretmenOzet: { rol: 'ogretmen', calistir: ogretmenOzeti_ },
  ogrenciDetay: { rol: 'ogretmen', calistir: ogrenciDetayi_ },
  ogrenciEkle: { rol: 'ogretmen', yaz: true, calistir: ogrenciEkle_ },
  ogrenciGuncelle: { rol: 'ogretmen', yaz: true, calistir: ogrenciGuncelle_ },
  ogrenciSifreSifirla: { rol: 'ogretmen', yaz: true, calistir: ogrenciSifreSifirla_ },
  notEkle: { rol: 'ogretmen', yaz: true, calistir: notEkle_ },
  notGuncelle: { rol: 'ogretmen', yaz: true, calistir: notGuncelle_ },
  notSil: { rol: 'ogretmen', yaz: true, calistir: function (v) { sil_('Notlar', bul_('Notlar', v.id)); } },
  hedefEkle: { rol: 'ogretmen', yaz: true, calistir: hedefEkle_ },
  hedefSureDegistir: { rol: 'ogretmen', yaz: true, calistir: hedefSureDegistir_ },
  hedefSil: { rol: 'ogretmen', yaz: true, calistir: hedefSil_ },
  randevuEkle: { rol: 'ogretmen', yaz: true, calistir: randevuEkle_ },
  randevuDurum: { rol: 'ogretmen', yaz: true, calistir: randevuDurum_ },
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
  var pazartesi = pazartesi_(hafta || bugun_());
  var simdi = simdi_().slice(0, 16);
  return {
    bugun: bugun_(),
    hafta: pazartesi,
    profil: profil_(ben.id),
    hedefler: hedefler_(ben.id),
    program: programHaftasi_(ben.id, pazartesi),
    bugunProgram: tablo_('Program').filter(function (x) { return x.ogrenciId === ben.id && x.tarih === bugun_(); }).map(programDisa_),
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
  tablo_('Program').forEach(function (p) {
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

function ogrenciDetayi_(v) {
  var k = ogrenci_(v.id);
  var pazartesi = pazartesi_(v.hafta || bugun_());
  return {
    bugun: bugun_(),
    hafta: pazartesi,
    ogrenci: { id: k.id, kullaniciAdi: k.kullaniciAdi, etiket: k.etiket, grup: k.grup, aktif: k.aktif === '1' },
    profil: profil_(k.id),
    hedefler: hedefler_(k.id),
    program: programHaftasi_(k.id, pazartesi),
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
  // Alttan yukarı silinir ki satır numaraları kaymasın.
  tablo_('Ilerlemeler').filter(function (i) { return i.hedefId === h.id; })
    .sort(function (a, b) { return b._satir - a._satir; })
    .forEach(function (i) { sil_('Ilerlemeler', i); });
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
  var bu = pazartesi_(tarih_(v.hafta, 'Hafta'));
  var sonraki = gunEkle_(bu, 7);
  var kaynak = programHaftasi_(k.id, bu);
  if (!kaynak.length) throw hata_('Bu haftada kopyalanacak görev yok.');
  if (programHaftasi_(k.id, sonraki).length) throw hata_('Sonraki haftada zaten görev var. Üzerine kopyalanmadı.');
  kaynak.forEach(function (p) {
    ekle_('Program', {
      id: Utilities.getUuid(), ogrenciId: k.id, tarih: gunEkle_(p.tarih, 7), ders: p.ders, sureDk: p.sureDk,
      konu: p.konu, aciklama: p.aciklama, tamamZamani: '', olusturma: simdi_()
    });
  });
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

function programHaftasi_(ogrenciId, pazartesi) {
  var pazar = gunEkle_(pazartesi, 6);
  return tablo_('Program').filter(function (p) {
    return p.ogrenciId === ogrenciId && p.tarih >= pazartesi && p.tarih <= pazar;
  }).map(programDisa_);
}

function programDisa_(p) {
  return { id: p.id, tarih: p.tarih, ders: p.ders, sureDk: Number(p.sureDk), konu: p.konu, aciklama: p.aciklama, tamamZamani: p.tamamZamani };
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
  var sayfa = sayfa_(ad);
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

function satirYaz_(ad, satirNo, o) {
  sayfa_(ad).getRange(satirNo, 1, 1, TABLOLAR[ad].length).setNumberFormat('@')
    .setValues([TABLOLAR[ad].map(function (s) { return yazilan_(o[s]); })]);
}

function ekle_(ad, o) {
  var liste = tablo_(ad);
  var sayfa = sayfa_(ad);
  var satirNo = sayfa.getLastRow() + 1;
  if (satirNo > sayfa.getMaxRows()) sayfa.insertRowsAfter(sayfa.getMaxRows(), 200);
  var yeni = { _satir: satirNo };
  TABLOLAR[ad].forEach(function (s) { yeni[s] = o[s] == null ? '' : String(o[s]); });
  satirYaz_(ad, satirNo, yeni);
  liste.push(yeni);
  return yeni;
}

function guncelle_(ad, kayit, degisiklik) {
  Object.keys(degisiklik).forEach(function (s) { kayit[s] = String(degisiklik[s]); });
  satirYaz_(ad, kayit._satir, kayit);
}

function sil_(ad, kayit) {
  sayfa_(ad).deleteRow(kayit._satir);
  BELLEK_[ad] = tablo_(ad).filter(function (x) { return x !== kayit; });
  BELLEK_[ad].forEach(function (x) { if (x._satir > kayit._satir) x._satir--; });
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
