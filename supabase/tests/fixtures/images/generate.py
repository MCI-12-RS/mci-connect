# Gera as imagens de teste da entity-image (INS.02): desenhos, com EXIF, GPS, XMP e comentários inventados.
# Uso: python3 supabase/tests/fixtures/images/generate.py supabase/tests/fixtures/images   (precisa do Pillow)
import sys
from PIL import Image, PngImagePlugin, ImageDraw, ImageCms
out=sys.argv[1]
def art(w,h):
    im=Image.new('RGB',(w,h),(40,90,160)); d=ImageDraw.Draw(im)
    d.rectangle((0,0,w//2,h//2),fill=(220,60,60)); d.ellipse((w//2,h//2,w-40,h-40),fill=(250,220,80))
    return im
def exif(orientation=None):
    e=Image.Exif()
    e[0x010F]='CameraSecreta'; e[0x010E]='LugarSecreto'
    if orientation: e[0x0112]=orientation
    g=e.get_ifd(0x8825); g[1]='S'; g[2]=(30.0,2.0,3.5); g[3]='W'; g[4]=(51.0,13.0,8.2); g[29]='2026:12:25'
    return e
icc=ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
art(1280,720).save(out+'/gps.jpg',quality=40,progressive=True,exif=exif(1),icc_profile=icc,comment=b'ComentarioSecreto')
art(720,1280).save(out+'/rotated.jpg',quality=40,exif=exif(6))
info=PngImagePlugin.PngInfo(); info.add_text('Comment','ComentarioSecreto'); info.add_itxt('XML:com.adobe.xmp','<x>XmpSecreto</x>')
art(1280,720).quantize(8).save(out+'/gps.png',optimize=True,exif=exif(),pnginfo=info)
art(1280,720).save(out+'/gps.webp',quality=40,exif=exif(),icc_profile=icc,xmp=b'<x>XmpSecreto</x>')
art(1000,1000).save(out+'/square.jpg',quality=10)
