/* Sunucu kurallarının testleri. Sonuç window.TEST içindedir. */
window.TEST = (function () {
  var gecen = 0, kalan = [];
  function dogru(ad, k) { if (k) gecen++; else kalan.push(ad); }
  function i(token, eylem, veri) { return JSON.parse(JSON.stringify(api({ token: token, eylem: eylem, veri: veri || {} }))); }
  function olur(ad, y) { dogru(ad + (y.ok ? '' : ' -> ' + y.hata), y.ok); return y.veri; }
  function olmaz(ad, y, kod) { dogru(ad, !y.ok && y.kod !== 'SUNUCU' && (!kod || y.kod === kod)); }

  // Özet algoritmasının taklidi doğru mu? (RFC 4231, 2. örnek)
  dogru('HMAC taklidi', SAHTE.hmac('what do ya want for nothing?', 'Jefe').slice(0, 4).join() === '91,220,193,70');

  SAHTE.sahip = false;
  var engellendi = false;
  try { kurulum(); } catch (e) { engellendi = true; }
  dogru('Ziyaretçi kurulum çalıştıramaz', engellendi && !SAHTE.ozellik.TABLO_ID);
  SAHTE.sahip = true;
  kurulum();
  var ilk = SAHTE.gunluk.join(' ').match(/Geçici şifre: (\S+)/)[1];
  kurulum();
  dogru('İkinci kurulum yeni öğretmen açmaz', SAHTE.defter.y.Kullanicilar.s.length === 2);
  SAHTE.sahip = false;
  engellendi = false;
  try { ogretmenSifresiSifirla(); } catch (e) { engellendi = true; }
  dogru('Ziyaretçi öğretmen şifresini sıfırlayamaz', engellendi);

  function girisYap(ad, sifre, yeni) {
    var g = olur(ad + ' giriş', i('', 'giris', { kullaniciAdi: ad, sifre: sifre }));
    olmaz(ad + ' şifre değiştirmeden ilerleyemez', i(g.token, ad === 'ogretmen' ? 'ogretmenOzet' : 'ogrenciPanel'), 'SIFRE');
    var s = olur(ad + ' şifre değiştirir', i(g.token, 'sifreDegistir', { eski: sifre, yeni: yeni, tekrar: yeni }));
    olmaz(ad + ' eski oturum kapanır', i(g.token, 'oturum'), 'OTURUM');
    return s.token;
  }
  var O = girisYap('ogretmen', ilk, 'test-ogretmen-1');
  var a = olur('Öğrenci A eklenir', i(O, 'ogrenciEkle', { kullaniciAdi: 'Ali.Test', etiket: 'Ali Test', grup: 'teknobil' }));
  var b = olur('Öğrenci B eklenir', i(O, 'ogrenciEkle', { kullaniciAdi: 'zeynep', etiket: 'Zeynep Test', grup: 'ozel' }));
  olmaz('Aynı kullanıcı adı eklenemez', i(O, 'ogrenciEkle', { kullaniciAdi: 'ALI.TEST', etiket: 'X', grup: 'ozel' }));
  var A = girisYap('ali.test', a.sifre, 'test-ali-12345');
  var B = girisYap('zeynep', b.sifre, 'test-zeynep-123');
  dogru('Profil eksik görünür', i(A, 'oturum').veri.profilEksik === true);
  olur('Profil kaydı', i(A, 'profilKaydet', { adSoyad: '=IMPORTXML("x")', baslangicTarihi: '2026-09-14', okul: 'Teknobil', sinif: '8a', hedef: '<img src=x onerror=alert(1)>' }));
  olur('Profil kaydı B', i(B, 'profilKaydet', { adSoyad: 'Zeynep Test', baslangicTarihi: '2026-10-01', okul: 'Test Lisesi', sinif: 'Mezun', hedef: 'Tıp' }));
  var pa = i(A, 'ogrenciPanel').veri.profil;
  dogru('Formül metin olarak döner', pa.adSoyad === '=IMPORTXML("x")');
  dogru('Sınıf tek biçime gelir', pa.sinif === '8/A' && sinif_('8. sınıf') === '8' && sinif_('10 - b') === '10/B' && sinif_('Mezun') === 'Mezun');
  olur('Profil güncellenir', i(A, 'profilKaydet', { adSoyad: 'Ali Test', baslangicTarihi: '2026-09-14', okul: 'Teknobil', sinif: '8/A', hedef: 'Fen lisesi' }));

  // Yetki: öğrenci hiçbir öğretmen işlemini yapamaz, oturumsuz kişi hiçbir şey yapamaz.
  Object.keys(EYLEMLER_).forEach(function (e) {
    var rol = EYLEMLER_[e].rol;
    if (rol === 'ogretmen') olmaz('Öğrenci yapamaz: ' + e, i(A, e, { id: a.id, ogrenciId: a.id }), 'YETKI');
    if (rol === 'ogrenci') olmaz('Öğretmen öğrenci adına yapamaz: ' + e, i(O, e), 'YETKI');
    if (rol !== 'herkes') olmaz('Oturumsuz yapılamaz: ' + e, i('', e), 'OTURUM');
  });
  olmaz('Bozuk imza', i(O.slice(0, -3) + 'AAA', 'ogretmenOzet'), 'OTURUM');
  olmaz('Öğrenci kimliğini değiştirme', i(A.replace(a.id, b.id), 'ogrenciPanel'), 'OTURUM');
  dogru('Bozuk istek hata döndürür', JSON.parse(doPost({ postData: { contents: 'bozuk{' } }).metin).ok === false);
  olmaz('constructor işlem değildir', i(O, 'constructor'));

  // Görüşme notu
  olur('Not eklenir', i(O, 'notEkle', { ogrenciId: a.id, tarih: '2026-12-01', metin: 'GIZLI-NOT-123' }));
  dogru('Öğretmen notu görür', i(O, 'ogrenciDetay', { id: a.id }).veri.notlar[0].metin === 'GIZLI-NOT-123');
  ['ogrenciPanel', 'oturum'].forEach(function (e) {
    var t = JSON.stringify(i(A, e, { id: a.id, ogrenciId: a.id, notlar: true }));
    dogru('Not öğrenciye gitmez: ' + e, t.indexOf('GIZLI') < 0 && t.indexOf('notlar') < 0);
  });

  // Hedef ve ilerleme
  var bugun = bugun_(), dun = gunEkle_(bugun, -1);
  function hedef(ek) {
    olur('Hedef eklenir', i(O, 'hedefEkle', Object.assign({ ogrenciId: a.id, tur: 'soru', baslik: 'Üslü sayılar', miktar: '100', baslangic: gunEkle_(bugun, -5), bitis: gunEkle_(bugun, 5) }, ek)));
    var l = SAHTE.defter.y.Hedefler.s; return l[l.length - 1][0];
  }
  function durum(id) { return i(A, 'ogrenciPanel').veri.hedefler.filter(function (h) { return h.id === id; })[0]; }
  var h1 = hedef();
  olur('İlerleme girilir', i(A, 'ilerlemeEkle', { hedefId: h1, tarih: dun, miktar: '40' }));
  dogru('Ara toplam', durum(h1).toplam === 40 && durum(h1).durum === 'devam');
  olur('İlerleme 2', i(A, 'ilerlemeEkle', { hedefId: h1, tarih: bugun, miktar: '60', aciklama: 'Bitti' }));
  dogru('Hedef kendiliğinden tamamlanır', durum(h1).durum === 'tamamlandi');
  olmaz('Gelecek güne giriş yok', i(A, 'ilerlemeEkle', { hedefId: h1, tarih: gunEkle_(bugun, 1), miktar: '5' }));
  olmaz('Eksi miktar yok', i(A, 'ilerlemeEkle', { hedefId: h1, tarih: bugun, miktar: '-5' }));
  olmaz('Başka öğrencinin hedefine giriş yok', i(B, 'ilerlemeEkle', { hedefId: h1, tarih: bugun, miktar: '5' }));
  olmaz('Başka öğrencinin hedefini tamamlayamaz', i(B, 'hedefTamamla', { id: h1, tamam: true }));
  var g1 = durum(h1).ilerlemeler[0].id;
  olmaz('Başka öğrencinin kaydını silemez', i(B, 'ilerlemeSil', { id: g1 }));
  olur('Kendi kaydını siler', i(A, 'ilerlemeSil', { id: g1 }));
  dogru('Silince hedef yeniden açılır', durum(h1).durum === 'devam' && durum(h1).toplam === 40);
  var h2 = hedef({ baslik: 'Eski deneme', tur: 'deneme', miktar: '3', bitis: dun });
  dogru('Süresi dolan hedef', durum(h2).durum === 'suresiDoldu');
  olmaz('Süresi dolana giriş yok', i(A, 'ilerlemeEkle', { hedefId: h2, tarih: dun, miktar: '1' }));
  olur('Süre uzatılır', i(O, 'hedefSureDegistir', { id: h2, bitis: bugun }));
  dogru('Uzatınca devam eder', durum(h2).durum === 'devam');
  olur('Süre geri alınır', i(O, 'hedefSureDegistir', { id: h2, bitis: dun }));
  var h3 = hedef({ baslik: 'Silinecek' });
  olur('g', i(A, 'ilerlemeEkle', { hedefId: h3, tarih: bugun, miktar: '1' }));
  olur('g', i(A, 'ilerlemeEkle', { hedefId: h1, tarih: bugun, miktar: '2' }));
  olur('g', i(A, 'ilerlemeEkle', { hedefId: h3, tarih: bugun, miktar: '1' }));
  olur('Hedef silinir', i(O, 'hedefSil', { id: h3 }));
  dogru('Yalnızca o hedefin kayıtları silinir', !durum(h3) && durum(h1).toplam === 42 && SAHTE.defter.y.Ilerlemeler.s.length === 3);

  // Program
  var paz = pazartesi_(bugun);
  dogru('Pazartesi hesabı', pazartesi_('2026-12-27') === '2026-12-21' && pazartesi_('2026-12-21') === '2026-12-21');
  olur('Program', i(O, 'programEkle', { ogrenciId: a.id, tarih: bugun, ders: '19:00–20:00', sureDk: '60', konu: 'Üslü sayılar' }));
  olur('Program', i(O, 'programEkle', { ogrenciId: a.id, tarih: gunEkle_(paz, 6), ders: '20:00–21:00', sureDk: '60', konu: 'Türkçe' }));
  olur('Eski saatsiz görev korunur', i(O,'programEkle',{ogrenciId:a.id,tarih:bugun,ders:'Eski matematik görevi',sureDk:45,konu:'Test 1',aciklama:'Önceden verildi'}));
  olur('Eski tarihli görev de korunur', i(O,'programEkle',{ogrenciId:a.id,tarih:gunEkle_(bugun,-60),ders:'Eski tarihli görev',sureDk:30}));
  olur('Öğretmen görev ekleyebilir',i(O,'gorevEkle',{ogrenciId:a.id,tarih:bugun,ders:'Yeni ek görev',aciklama:'Kitabı oku'}));
  var gp = i(A,'ogrenciPanel').veri;
  var ek = gp.gorevler.filter(function(p){return p.ders==='Yeni ek görev';})[0];
  dogru('Eski ve yeni görevler yalnızca ayrı listede',gp.gorevler.length===3 && gp.program.length===2 && gp.bugunProgram.length===1 && gp.gorevler.some(function(p){return p.ders==='Eski tarihli görev';}));
  dogru('Diğer öğrenci görevleri göremez',i(B,'ogrenciPanel').veri.gorevler.length===0);
  olmaz('Öğrenci görev ekleyemez',i(A,'gorevEkle',{ogrenciId:a.id,tarih:bugun,ders:'Yetkisiz'}));
  olmaz('Öğrenci görev silemez',i(A,'gorevSil',{id:ek.id}));
  olmaz('Başka öğrencinin görevini tikleyemez',i(B,'programTikle',{id:ek.id,tamam:true}));
  olur('Öğrenci görev tikler',i(A,'programTikle',{id:ek.id,tamam:true}));
  dogru('Öğretmen tıklamayı görür',!!i(O,'ogrenciDetay',{id:a.id}).veri.gorevler.find(function(p){return p.id===ek.id;}).tamamZamani);
  olur('Öğrenci tiki kaldırır',i(A,'programTikle',{id:ek.id,tamam:false}));
  dogru('Tiki kaldırma kaydedilir',!i(A,'ogrenciPanel').veri.gorevler.find(function(p){return p.id===ek.id;}).tamamZamani);
  olmaz('Çizelge satırı görevden silinemez',i(O,'gorevSil',{id:gp.program[0].id}));
  olur('Öğretmen görevi kaldırır',i(O,'gorevSil',{id:ek.id}));
  dogru('Kaldırılan görev yok, eski görevler duruyor',i(A,'ogrenciPanel').veri.gorevler.length===2);
  var g = i(A, 'ogrenciPanel').veri.bugunProgram[0];
  olur('Tiklenir', i(A, 'programTikle', { id: g.id, tamam: true, tamamZamani: '2020-01-01 00:00:00' }));
  g = i(O, 'ogrenciDetay', { id: a.id }).veri.program.filter(function (p) { return p.id === g.id; })[0];
  dogru('Tik saati sunucudan gelir', g.tamamZamani.slice(0, 16) === simdi_().slice(0, 16) || g.tamamZamani.slice(0, 10) === bugun);
  olmaz('Başkasının görevi tiklenemez', i(B, 'programTikle', { id: g.id, tamam: true }));
  var mevcut = i(A,'ogrenciPanel').veri.program;
  var hp = {ogrenciId:a.id,hafta:paz,onceki:mevcut,satirlar:mevcut};
  olmaz('Tamamlanan görev silinmez',i(O,'haftaKaydet',Object.assign({},hp,{satirlar:[]})));
  olur('Hafta korunur',i(O,'haftaKaydet',hp));
  dogru('Haftayı kaydetmek eski görevleri etkilemez',i(A,'ogrenciPanel').veri.gorevler.length===2);
  dogru('Onay saati korundu',i(A,'ogrenciPanel').veri.bugunProgram[0].tamamZamani===g.tamamZamani);
  var yeniHafta={ogrenciId:b.id,hafta:paz,onceki:[],satirlar:Array.from({length:7},function(_,n){return {ders:'19:00–20:00',konu:'Ders '+n,sureDk:60,tarih:gunEkle_(paz,n)};})};
  olmaz('Hafta dışında görev reddedilir',i(O,'haftaKaydet',Object.assign({},yeniHafta,{satirlar:yeniHafta.satirlar.concat([{ders:'Ek',sureDk:45,tarih:gunEkle_(paz,7)}])})));
  olur('Yedi günlük plan',i(O,'haftaKaydet',yeniHafta));
  var bugunB=i(B,'ogrenciPanel').veri;
  dogru('Yalnız bugünkü görev',bugunB.bugunProgram.length===1&&bugunB.bugunProgram[0].tarih===bugun&&bugunB.program.length===7);
  olmaz('Çift kayıt önlenir',i(O,'haftaKaydet',yeniHafta),'CAKISMA');
  olur('Deneme haftası kaldırılır',i(O,'haftaKaydet',{ogrenciId:b.id,hafta:paz,onceki:bugunB.program,satirlar:[]}));

  var kop = olur('Hafta kopyalanır', i(O, 'programKopyala', { ogrenciId: a.id, hafta: paz }));
  var kp = i(O, 'ogrenciDetay', { id: a.id }).veri.program.filter(function (p) { return p.tarih >= kop.hafta; });
  dogru('Kopyada tik yok', kp.length === 2 && kp.every(function (p) { return !p.tamamZamani; }));
  dogru('Görevler sonraki haftaya kopyalanmaz',i(A,'ogrenciPanel').veri.gorevler.length===2);
  olmaz('İkinci kez kopyalanmaz', i(O, 'programKopyala', { ogrenciId: a.id, hafta: paz }));
  olmaz('Gelecek görev tiklenemez', i(A, 'programTikle', { id: kp[1].id, tamam: true }));

  // Randevu ve özet
  olur('Randevu', i(O, 'randevuEkle', { ogrenciId: b.id, tarih: gunEkle_(bugun, 2), saat: '17:30', konu: 'Haftalık görüşme' }));
  olmaz('Bozuk saat', i(O, 'randevuEkle', { ogrenciId: b.id, tarih: bugun, saat: '25:00' }));
  olmaz('Bozuk tarih', i(O, 'randevuEkle', { ogrenciId: b.id, tarih: '2026-02-30', saat: '10:00' }));
  dogru('Randevu yalnızca sahibinde', i(B, 'ogrenciPanel').veri.randevular.length === 1 && i(A, 'ogrenciPanel').veri.randevular.length === 0);
  dogru('B, A\'nın verisini görmez', i(B, 'ogrenciPanel').veri.hedefler.length === 0 && i(B, 'ogrenciPanel').veri.program.length === 0);
  var oz = olur('Özet', i(O, 'ogretmenOzet'));
  dogru('Özet içeriği', oz.ogrenciler.length === 2 && oz.hedefler.length === 2 && oz.randevular.length === 1 && oz.gunluk.length === 1);
  dogru('Özet şifre bilgisi içermez', !/sifreOzet|tuz/.test(JSON.stringify(oz)));

  // Hesap
  function zey(ek) { return Object.assign({ id: b.id, kullaniciAdi: 'zeynep', adSoyad: 'Zeynep Test', grup: 'ozel', aktif: '1', okul: 'Test Lisesi', sinif: 'Mezun', hedef: 'Tıp', baslangicTarihi: '2026-10-01' }, ek); }
  olur('Pasife alınır', i(O, 'ogrenciGuncelle', zey({ aktif: '0' })));
  olmaz('Pasif öğrencinin oturumu kapanır', i(B, 'ogrenciPanel'), 'OTURUM');
  olmaz('Pasif öğrenci giremez', i('', 'giris', { kullaniciAdi: 'zeynep', sifre: 'test-zeynep-123' }));
  olur('Aktif edilir', i(O, 'ogrenciGuncelle', zey()));
  for (var n = 0; n < 5; n++) i('', 'giris', { kullaniciAdi: 'zeynep', sifre: 'yanlis' });
  olmaz('5 hatadan sonra kilit', i('', 'giris', { kullaniciAdi: 'zeynep', sifre: 'test-zeynep-123' }));
  SAHTE.onbellek = {};
  olur('Kilit açılınca girer', i('', 'giris', { kullaniciAdi: 'zeynep', sifre: 'test-zeynep-123' }));

  // Öğrenci yönetimi
  function kisi(id) { return i(O, 'ogretmenOzet').veri.ogrenciler.filter(function (x) { return x.id === id; })[0]; }
  olur('Bilgiler değişir', i(O, 'ogrenciGuncelle', zey({ adSoyad: 'Zeynep Yeni', kullaniciAdi: 'zeynep.yeni', grup: 'teknobil', okul: 'Yeni Okul', sinif: '12c', hedef: 'Hukuk' })));
  var kz = kisi(b.id);
  dogru('Bütün alanlar güncellendi', kz.ad === 'Zeynep Yeni' && kz.kullaniciAdi === 'zeynep.yeni' && kz.grup === 'teknobil' && kz.okul === 'Yeni Okul' && kz.sinif === '12/C' && kz.hedef === 'Hukuk' && kz.baslangicTarihi === '2026-10-01');
  olmaz('Başkasının kullanıcı adı verilemez', i(O, 'ogrenciGuncelle', zey({ kullaniciAdi: 'ali.test' })));
  olmaz('Öğretmenin kullanıcı adı verilemez', i(O, 'ogrenciGuncelle', zey({ kullaniciAdi: 'ogretmen' })));
  olmaz('Girilmiş bilgi boşaltılamaz', i(O, 'ogrenciGuncelle', zey({ okul: '' })));
  dogru('Hatalı kayıt hiçbir şeyi değiştirmez', kisi(b.id).kullaniciAdi === 'zeynep.yeni');
  for (n = 0; n < 6; n++) i('', 'giris', { kullaniciAdi: 'zeynep.yeni', sifre: 'yanlis' });
  var eski = i('', 'giris', { kullaniciAdi: 'ali.test', sifre: 'test-ali-12345' }).veri.token;
  olmaz('Kısa şifre verilemez', i(O, 'ogrenciSifreSifirla', { id: b.id, sifre: 'kisa' }));
  var ys = olur('Öğretmen şifreyi kendisi yazar', i(O, 'ogrenciSifreSifirla', { id: b.id, sifre: 'yeni-sifre-77' }));
  dogru('Yazılan şifre kullanılır', ys.sifre === 'yeni-sifre-77' && ys.kullaniciAdi === 'zeynep.yeni');
  olmaz('Eski şifre geçmez', i('', 'giris', { kullaniciAdi: 'zeynep.yeni', sifre: 'test-zeynep-123' }));
  var yg = olur('Yenilenince kilit de kalkar', i('', 'giris', { kullaniciAdi: 'zeynep.yeni', sifre: 'yeni-sifre-77' }));
  dogru('Öğrenci şifresini değiştirmek zorunda', yg.ben.sifreDegismeli === true);
  dogru('Boş bırakınca rastgele şifre', olur('Rastgele', i(O, 'ogrenciSifreSifirla', { id: b.id, sifre: '' })).sifre.length === 10);
  olmaz('Öğretmen hesabı buradan sıfırlanamaz', i(O, 'ogrenciSifreSifirla', { id: SAHTE.defter.y.Kullanicilar.s[1][0] }));
  dogru('Diğer öğrencinin oturumu etkilenmez', i(eski, 'oturum').ok);
  var c = olur('Öğrenci C', i(O, 'ogrenciEkle', { kullaniciAdi: 'cem', etiket: 'Cem', grup: 'ozel' }));
  olur('Bilgisi olmayan öğrencinin adı değişir', i(O, 'ogrenciGuncelle', { id: c.id, kullaniciAdi: 'cem', adSoyad: 'Cem Test', grup: 'ozel', aktif: '1', okul: '', sinif: '', hedef: '', baslangicTarihi: '' }));
  dogru('Bilgileri yine öğrenciye sorulur', kisi(c.id).ad === 'Cem Test' && !kisi(c.id).profilVar);

  // Hız: hızlı kopya ve tek yanıtta ekran
  i(O, 'ogretmenOzet'); i(O, 'ogrenciDetaylari');
  var acilis = SAHTE.acilis;
  i(O, 'ogretmenOzet'); i(O, 'ogrenciDetay', { id: a.id }); i(A, 'oturum');
  dogru('Okurken E-Tablo açılmaz', SAHTE.acilis === acilis);
  function gor(token, eylem, veri, g) { return JSON.parse(JSON.stringify(api({ token: token, eylem: eylem, veri: veri, gorunum: g }))); }
  var y = gor(O, 'notEkle', { ogrenciId: a.id, tarih: bugun, metin: 'GIZLI-IKI' }, { eylem: 'ogrenciDetay', veri: { id: a.id } });
  dogru('Kayıtla birlikte yeni ekran döner', y.ok && y.gorunum.veri.notlar.some(function (n) { return n.metin === 'GIZLI-IKI'; }));
  dogru('Sonraki okuma da günceldir', i(O, 'ogrenciDetay', { id: a.id }).veri.notlar.length === 2);
  A = i('', 'giris', { kullaniciAdi: 'ali.test', sifre: 'test-ali-12345' }).veri.token;
  ['ogrenciDetay', 'ogrenciDetaylari', 'ogretmenOzet', 'notEkle', 'constructor'].forEach(function (e) {
    var t = gor(A, 'oturum', {}, { eylem: e, veri: { id: a.id, ogrenciId: a.id, tarih: bugun, metin: 'x' } });
    dogru('Öğrenci ekran isteğiyle öğretmen verisi alamaz: ' + e, t.ok && t.gorunum === null);
  });
  dogru('Öğrencinin ilk ekranında not yok', JSON.stringify(gor(A, 'oturum', {}, { eylem: 'ilk' })).indexOf('GIZLI') < 0);
  dogru('Oturumsuz ekran verilmez', !gor('', 'ogretmenOzet', {}, { eylem: 'ilk' }).gorunum);
  var gg = gor('', 'giris', { kullaniciAdi: 'ogretmen', sifre: 'test-ogretmen-1' }, { eylem: 'ilk' });
  dogru('Girişle birlikte ilk ekran gelir', gg.gorunum.eylem === 'ogretmenOzet');
  dogru('Şifre değiştirmeden ekran gelmez', gor('', 'giris', { kullaniciAdi: 'cem', sifre: c.sifre }, { eylem: 'ilk' }).gorunum === null);
  dogru('Toplu detay yalnızca aktif öğrenciler', i(O, 'ogrenciDetaylari').veri.length === 3);

  // Tabloda elle satır silinince yanlış satıra yazılmaz (hızlı kopya eski kalsa bile)
  olur('n', i(O, 'notEkle', { ogrenciId: a.id, tarih: bugun, metin: 'UCUNCU' }));
  var NS = SAHTE.defter.y.Notlar.s, uc = NS[NS.length - 1][0], ikiId = NS[NS.length - 2][0];
  NS.splice(1, 1);
  olur('Kayan satır bulunur', i(O, 'notGuncelle', { id: uc, tarih: bugun, metin: 'UCUNCU-YENI' }));
  dogru('Doğru satır değişti', NS.length === 3 && NS[1][0] === ikiId && NS[1][3] === 'GIZLI-IKI' && NS[2][3] === 'UCUNCU-YENI');
  NS.splice(1, 1);
  olur('Kayan satır silinir', i(O, 'notSil', { id: uc }));
  dogru('Yalnızca o satır silindi', NS.length === 1);
  onEdit();
  dogru('Elle düzenlemeden sonra taze okunur', i(O, 'ogrenciDetay', { id: a.id }).veri.notlar.length === 0);

  // Büyük tablo parçalı saklanır
  for (n = 0; n < 12; n++) i(O, 'notEkle', { ogrenciId: a.id, tarih: bugun, metin: new Array(9000).join('ş') + n });
  acilis = SAHTE.acilis;
  dogru('Büyük tablo parçalı okunur', i(O, 'ogrenciDetay', { id: a.id }).veri.notlar.length === 12 && SAHTE.acilis === acilis && SAHTE.onbellek.t_Notlar.charAt(0) === '#');
  tablo_('Notlar').slice().forEach(function (x) { i(O, 'notSil', { id: x.id }); });
  BELLEK_ = {};
  olur('n', i(O, 'notEkle', { ogrenciId: a.id, tarih: bugun, metin: 'GIZLI-NOT-123' }));

  return { gecen: gecen, kalan: kalan };
})();
