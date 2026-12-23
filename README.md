# Öğrenci Takip Paneli

Öğretmenin ve öğrencilerin kendi kullanıcı adı ve şifreleriyle girdiği takip paneli.

- **Ekranlar** GitHub Pages'te durur: https://ilberekli.github.io/ogrencipanel/
- **Veriler ve yetki kontrolü** öğretmenin kendi Google hesabındadır: Google E-Tablosu ve ona bağlı Apps Script (`Kod.gs`).

## Kurulum (bir kez yapılır)

1. [sheets.new](https://sheets.new) adresinden boş bir Google E-Tablosu açın. Adını "Öğrenci Takip Paneli" yapın. **Bu tabloyu kimseyle paylaşmayın**, görüşme notları da içinde duracak.
2. Üst menüden **Uzantılar > Apps Komut Dosyası** seçin.
3. Açılan düzenleyicideki `Kod.gs` dosyasının içini silin, bu depodaki `Kod.gs` içeriğini yapıştırıp kaydedin.
4. Üstteki fonksiyon listesinden `kurulum` seçip **Çalıştır**a basın. Google izin isteyecek; kendi hesabınızla onaylayın. "Google bu uygulamayı doğrulamadı" uyarısı, kodu kendiniz eklediğiniz için çıkar.
5. Alttaki **Yürütme günlüğü**nde kullanıcı adınız (`ogretmen`) ve geçici şifreniz yazar.
6. Sağ üstten **Dağıt > Yeni dağıtım** seçin, türü **Web uygulaması** yapın:
   - Şu kullanıcı olarak yürüt: **Ben**
   - Erişimi olanlar: **Herkes**
7. Verilen `https://script.google.com/macros/s/.../exec` adresini bu depodaki `ayar.js` dosyasında tırnakların arasına yazın.

Öğrencilere yalnızca GitHub Pages adresini gönderin.

`Kod.gs` değişirse yeni içeriği yapıştırıp **Dağıt > Dağıtımları yönet > Düzenle > Sürüm: Yeni sürüm** ile yayınlayın. Adres aynı kalır.

Öğretmen şifresi unutulursa düzenleyiciden `ogretmenSifresiSifirla` fonksiyonunu çalıştırın; yeni geçici şifre günlükte yazar.

## Güvenlik

- Görüşme notları öğrencinin isteğiyle sunucudan hiç gönderilmez.
- Öğrenci yalnızca kendi kayıtlarını görebilir ve değiştirebilir; bu kontrol sunucuda yapılır.
- Şifreler tabloda açık yazılmaz. 5 hatalı denemeden sonra giriş 15 dakika kilitlenir.
- Bu depo herkese açıktır. İçinde öğrenci verisi veya şifre yoktur, eklenmemelidir.

## Geliştirme

`test/onizleme.ps1`, paneli Google servislerinin bellekte çalışan taklitleriyle `test/onizleme.html` olarak hazırlar. Sayfa açılınca test sonuçları `window.TEST` içindedir.
