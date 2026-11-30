#!/bin/bash
# ASISTA native Android ilovalari (WebView qobigʻi): Teacher + Student. Domen oʻzgarsa: native/app/build.gradle dagi HOST
export JAVA_HOME=/home/unichat/android/jdk ANDROID_HOME=/home/unichat/android/sdk PATH=/home/unichat/android/jdk/bin:$PATH
export ASISTA_KS_PASS='qkxblDQkssnyuxtIoqZx4hMB'
cd /opt/asista/android/native || exit 1
# frontend APK ichiga: oxirgi yangilangan sayt fayllari (APK yuklamalarisiz)
rm -rf app/src/main/assets/www && mkdir -p app/src/main/assets/www
rsync -a --exclude 'download/' --exclude '*.apk' --exclude '*.aab' /opt/asista/www/asista/ app/src/main/assets/www/
./gradlew -q assembleTeacherRelease assembleStudentRelease </dev/null 2>&1 | grep -v "^\s*$" | grep -v "warning:\|Note:" | tail -20
V=$(grep -o "versionName '[^']*'" app/build.gradle | cut -d"'" -f2)
rm -f /home/unichat/Desktop/ASISTA-APK/*.apk /opt/asista/www/asista/download/*.apk
cp app/build/outputs/apk/teacher/release/app-teacher-release.apk /home/unichat/Desktop/ASISTA-APK/ASISTA-Teacher-$V.apk
cp app/build/outputs/apk/student/release/app-student-release.apk /home/unichat/Desktop/ASISTA-APK/ASISTA-Student-$V.apk
cp /home/unichat/Desktop/ASISTA-APK/*.apk /opt/asista/www/asista/download/
cp /opt/asista/www/asista/download/ASISTA-Teacher-$V.apk /opt/asista/www/asista/download/ASISTA-Teacher.apk
cp /opt/asista/www/asista/download/ASISTA-Student-$V.apk /opt/asista/www/asista/download/ASISTA-Student.apk
ls -la /home/unichat/Desktop/ASISTA-APK/
