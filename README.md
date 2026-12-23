# Öğrenci Takip Paneli

Öğretmenin ve öğrencilerin kendi kullanıcı adı ve şifreleriyle girdiği takip paneli. Google Apps Script üzerinde çalışır, bütün kayıtlar öğretmenin kendi Google E-Tablosunda tutulur.

## Kurulum (bir kez yapılır)

1. [sheets.new](https://sheets.new) adresinden boş bir Google E-Tablosu açın. Adını "Öğrenci Takip Paneli" yapın. **Bu tabloyu kimseyle paylaşmayın**, görüşme notları da içinde duracak.
2. Üst menüden **Uzantılar > Apps Komut Dosyası** seçin.
3. Açılan düzenleyicideki `Kod.gs` dosyasının içini silin, bu depodaki `Kod.gs` içeriğini yapıştırın.
4. **Dosyalar** yanındaki **+** işaretinden **HTML** seçin, adını `Index` yazın. İçini silip bu depodaki `Index.html` içeriğini yapıştırın.
5. Kaydedin. Üstteki fonksiyon listesinden `kurulum` seçip **Çalıştır**a basın. Google izin isteyecek; kendi hesabınızla onaylayın. "Google bu uygulamayı doğrulamadı" uyarısı, kodu kendiniz eklediğiniz için çıkar.
6. Alttaki **Yürütme günlüğü**nde kullanıcı adınız (`ogretmen`) ve geçici şifreniz yazar.
7. Sağ üstten **Dağıt > Yeni dağıtım** seçin, türü **Web uygulaması** yapın:
   - Şu kullanıcı olarak yürüt: **Ben**
   - Erişimi olanlar: **Herkes**
8. **Dağıt**a basın. Verilen web adresi panelinizin adresidir; öğrencilerinize bu adresi gönderin.

Kod değişirse yeni içeriği yapıştırıp **Dağıt > Dağıtımları yönet > Düzenle > Sürüm: Yeni sürüm** ile yayınlayın. Adres aynı kalır.

Öğretmen şifresi unutulursa düzenleyiciden `ogretmenSifresiSifirla` fonksiyonunu çalıştırın; yeni geçici şifre günlükte yazar.

## Güvenlik

- Görüşme notları öğrencinin isteğiyle sunucudan hiç gönderilmez.
- Öğrenci yalnızca kendi kayıtlarını görebilir ve değiştirebilir; bu kontrol sunucuda yapılır.
- Şifreler tabloda açık yazılmaz. 5 hatalı denemeden sonra giriş 15 dakika kilitlenir.
- Bu depoda öğrenci verisi veya şifre yoktur, eklenmemelidir.

## Geliştirme

`test/onizleme.ps1`, paneli Google servislerinin bellekte çalışan taklitleriyle `test/onizleme.html` olarak hazırlar. Sayfa açılınca test sonuçları `window.TEST` içindedir.
