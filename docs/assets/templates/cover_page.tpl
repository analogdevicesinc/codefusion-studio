<h1>{{ config.site_name }}</h1>
<img src="../assets/images/cfs-logo.svg" height="200" width="200"/>
{% if config.extra.cfs_version %}
<p class="cover-version">Version {{ config.extra.cfs_version }}</p>
{% endif %}
