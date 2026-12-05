'use strict';

const fs = require('fs');
const path = require('path');
const gulp = require('gulp');

function clean() {
    return fs.promises.rm(path.join(__dirname, 'dist'), { recursive: true, force: true });
}

function application() {
    return gulp.src(['src/**/*', '!src/**/*.md'], { base: 'src', dot: true, encoding: false })
        .pipe(gulp.dest('dist'));
}

function angular() {
    return gulp.src([
        'node_modules/angular/angular.min.js{,.map}',
        'node_modules/angular-route/angular-route.min.js{,.map}'
    ], { base: 'node_modules', encoding: false })
        .pipe(gulp.dest('dist/vendor'));
}

function icons() {
    return gulp.src([
        'node_modules/bootstrap-icons/font/bootstrap-icons.css',
        'node_modules/bootstrap-icons/font/fonts/*.woff{,2}'
    ], { base: 'node_modules/bootstrap-icons/font', encoding: false })
        .pipe(gulp.dest('dist/vendor/bootstrap-icons'));
}

function fonts() {
    return gulp.src([
        'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
        'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
        'node_modules/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2',
        'node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'
    ], { encoding: false })
        .pipe(gulp.dest('dist/vendor/fonts'));
}

const build = gulp.series(clean, gulp.parallel(application, angular, icons, fonts));

function watch() {
    return gulp.watch('src/**/*', build);
}

exports.build = build;
exports.watch = gulp.series(build, watch);
