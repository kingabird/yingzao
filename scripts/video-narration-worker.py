"""Bridge Yingzao preview jobs to the existing Qwen narration package."""
import argparse
import json
import os
import signal
from pathlib import Path
import sys
import time


def check_base_model(model):
    config = json.loads((model / 'config.json').read_text())
    if config.get('tts_model_type') != 'base':
        raise ValueError('所选权重不是 Base 模型')
    for name in ('model.safetensors', 'tokenizer_config.json', 'vocab.json', 'merges.txt',
                 'speech_tokenizer/config.json', 'speech_tokenizer/model.safetensors'):
        if not (model / name).is_file() or (model / name).stat().st_size == 0:
            raise ValueError(f'Base 权重不完整：{name}')


def base_path(qwen_root):
    return Path(os.environ.get('YINGZAO_BASE_MODEL') or qwen_root / 'models/Qwen3-TTS-12Hz-1.7B-Base-6bit').resolve()


def generate_voice_clone(qwen_root, job_dir, job):
    # Load once per job, reuse across scenes, and never download fallback weights.
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    import numpy as np
    import wave
    from mlx_audio.tts.utils import load_model
    from video_narration.profiles import load_profile
    from video_narration.script import parse_scene_markdown
    from video_narration.service import FullTrackNarrationService, NarrationService
    model_path = base_path(qwen_root)
    check_base_model(model_path)
    model = load_model(str(model_path))
    if not model.speech_tokenizer.has_encoder:
        raise ValueError('Base 参考音频编码器未就绪')
    profile = load_profile(job_dir / 'profiles.json', job['profile'])
    scenes = parse_scene_markdown((job_dir / 'script.md').read_text())

    def synthesize(text, output, settings):
        chunks = []
        sample_rate = None
        options = dict(text=text, temperature=settings.temperature, top_k=settings.top_k,
                       repetition_penalty=settings.repetition_penalty)
        results = model.generate(**options, ref_audio=str(job_dir / 'reference.wav'),
                                 ref_text=(job_dir / 'reference.txt').read_text(), lang_code='Chinese')
        for result in results:
            if sample_rate is not None and sample_rate != result.sample_rate:
                raise ValueError('Base 输出采样率不一致')
            sample_rate = result.sample_rate
            chunks.append(np.asarray(result.audio).reshape(-1))
        if not chunks or not sample_rate:
            raise ValueError('Base 未生成音频')
        audio = np.concatenate(chunks)
        if not audio.size or not np.isfinite(audio).all():
            raise ValueError('Base 输出音频无效')
        pcm = (np.clip(audio, -1, 1) * 32767).astype('<i2')
        with wave.open(str(output), 'wb') as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(sample_rate)
            wav.writeframes(pcm.tobytes())

    output = job_dir / 'output'
    if job['mode'] == 'full_track':
        FullTrackNarrationService(synthesize).generate('\n\n'.join(scene.text for scene in scenes), profile, output)
    else:
        NarrationService(synthesize).generate(scenes, profile, output)


def profile_speakers(model, default_speaker):
    """Read capabilities from the cached model without loading MLX or downloading."""
    cache = Path(os.environ.get('HF_HUB_CACHE') or os.environ.get('HUGGINGFACE_HUB_CACHE')
                 or str(Path(os.environ.get('HF_HOME', str(Path.home() / '.cache/huggingface'))) / 'hub'))
    size = '0.6B' if model == '0.6b' else '1.7B'
    repo = cache / f'models--mlx-community--Qwen3-TTS-12Hz-{size}-CustomVoice-6bit'
    try:
        revision = (repo / 'refs/main').read_text().strip()
        config = json.loads((repo / 'snapshots' / revision / 'config.json').read_text())
        speakers = list(config['talker_config']['spk_id'])
        if speakers and all(isinstance(speaker, str) for speaker in speakers):
            return speakers
    except (OSError, KeyError, ValueError, TypeError):
        pass
    return [default_speaker]


def write_job(path, value):
    pending = path.with_suffix('.pending')
    pending.write_text(json.dumps(value, ensure_ascii=False), encoding='utf-8')
    pending.replace(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--qwen-root', required=True, type=Path)
    parser.add_argument('--job-dir', type=Path)
    parser.add_argument('--mlx-runtime', action='store_true')
    args = parser.parse_args()
    sys.path.insert(0, str(args.qwen_root / 'src'))
    profiles_path = args.qwen_root / 'config/narration-profiles.yaml'
    if args.job_dir is None:
        import yaml
        from dataclasses import asdict
        from video_narration.profiles import load_profile
        profiles = yaml.safe_load(profiles_path.read_text(encoding='utf-8'))['profiles']
        result = []
        for name in profiles:
            profile = asdict(load_profile(profiles_path, name))
            profile['speakers'] = profile_speakers(profile['model'], profile['speaker'])
            result.append(profile)
        base = dict(name='voice-clone', label='Base · 音色克隆', model='base',
                    speaker='', speakers=[], instruction='', temperature=0.9, top_k=50,
                    repetition_penalty=1.05, pause_between_sentences_ms=180, available=True)
        try:
            check_base_model(base_path(args.qwen_root))
        except (OSError, ValueError) as error:
            base.update(available=False, error=f'Base 未就绪：{error}')
        result.append(base)
        print(json.dumps(result, ensure_ascii=False))
        return

    path = args.job_dir / 'job.json'
    job = json.loads(path.read_text(encoding='utf-8'))
    try:
        if job.get('model') == 'base' and not args.mlx_runtime:
            mlx_python = str(args.qwen_root / '.venv-mlx/bin/python')
            os.execv(mlx_python, [mlx_python, __file__, *sys.argv[1:], '--mlx-runtime'])
        job.update(status='running', pid=os.getpid())
        write_job(path, job)
        def timeout(_signal, _frame):
            raise RuntimeError('配音超过 30 分钟，请缩短文稿后重试')
        signal.signal(signal.SIGALRM, timeout)
        signal.alarm(1800)
        if job.get('model') == 'base':
            generate_voice_clone(args.qwen_root, args.job_dir, job)
        else:
            if job.get("model") not in (None, "1.7b", "0.6b"):
                raise ValueError("此配音模型已不支持，请重新选择预设")
            from video_narration.cli import generate_from_project, generate_full_track_from_project
            from video_narration.runtime import MLXNarrationGenerator
            generate = generate_full_track_from_project if job['mode'] == 'full_track' else generate_from_project
            generate(args.job_dir / 'narration.yaml', args.job_dir / 'profiles.json', MLXNarrationGenerator())
        output = args.job_dir / 'output'
        files = sorted(str(item.relative_to(output)) for item in output.rglob('*') if item.is_file())
        audio = 'full-track.wav' if job['mode'] == 'full_track' else 'master.wav'
        import wave
        with wave.open(str(output / audio), 'rb') as wav:
            duration = wav.getnframes() / wav.getframerate()
            if duration <= 0:
                raise ValueError('生成的音轨为空')
        job.update(status='succeeded', files=files, duration=duration)
    except Exception as error:
        job.update(status='failed', error=str(error)[-2000:])
    finally:
        signal.alarm(0)
        job['finishedAt'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        write_job(path, job)


if __name__ == '__main__':
    main()
