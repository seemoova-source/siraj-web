package com.seemoova.library;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Thin full-screen shell around the live library site.
 *
 * The library is a normal web app served from GitHub Pages, so the shell just
 * loads it with JS + DOM storage enabled (the reader keeps its place in
 * localStorage) and maps the hardware back button to WebView history, so a
 * reader backs out of a chapter instead of leaving the app.
 */
public class MainActivity extends Activity {
  private static final String START_URL = "https://seemoova-source.github.io/siraj-web/";
  private WebView web;

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setCacheMode(WebSettings.LOAD_DEFAULT);
    s.setSupportZoom(false);
    web.setBackgroundColor(0xff0a0908);
    web.setWebViewClient(new WebViewClient());
    setContentView(web);
    web.loadUrl(START_URL);
  }

  @Override
  public boolean onKeyDown(int keyCode, KeyEvent event) {
    if (keyCode == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
      web.goBack();
      return true;
    }
    return super.onKeyDown(keyCode, event);
  }

  @Override
  protected void onPause() {
    super.onPause();
    if (web != null) web.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (web != null) web.onResume();
  }
}
